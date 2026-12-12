import {publishByIndependentOwner} from './helpers/configuration';
import {getDemoAccounts, loginDemoUser as login, resolvePython} from './fixtures';
import {test, expect, type Page} from '@playwright/test';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root = path.resolve(import.meta.dirname, '../..');

function seedOwner() {
  getDemoAccounts();
  execFileSync(
    resolvePython(),
    [
      '-c',
      "import os,json,psycopg;from pathlib import Path;from urllib.parse import urlsplit;assert urlsplit(os.environ['ADMIN_DATABASE_URL']).path.startswith('/shield_access_check_');d=json.loads(Path('.runtime/demo-accounts.json').read_text());u=next(x['id'] for x in d['accounts'] if x['identifier']=='admin@shield.demo');c=psycopg.connect(os.environ['ADMIN_DATABASE_URL']);c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id) SELECT tenant_id,site_id,user_id FROM memberships WHERE user_id=%s AND role=%s ON CONFLICT DO NOTHING',(u,'tenant_admin'));v=next(x['id'] for x in d['accounts'] if x['identifier']=='reviewer2@shield.demo');c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id) SELECT tenant_id,site_id,user_id FROM memberships WHERE user_id=%s AND role=%s ON CONFLICT DO NOTHING',(v,'reviewer'));c.commit();c.close()",
    ],
    {cwd: root, stdio: 'pipe'},
  );
}

function clearGeofence() {
  execFileSync(
    resolvePython(),
    [
      '-c',
      "import os,psycopg;from urllib.parse import urlsplit;assert urlsplit(os.environ['ADMIN_DATABASE_URL']).path.startswith('/shield_access_check_');c=psycopg.connect(os.environ['ADMIN_DATABASE_URL']);c.execute('DELETE FROM geofence_proposals');c.execute(\"UPDATE sites SET boundary=NULL, buffer_m=500, boundary_source='', boundary_updated_at=NULL\");c.execute('DELETE FROM sensitive_places');c.commit();c.close()",
    ],
    {cwd: root, stdio: 'pipe'},
  );
}

async function publishMapAndPriority(admin: Page, enabled: boolean, reason: string, approval: string) {
  for (const label of ['Explainable inspection priority', 'Approximate observation map']) {
    const cb = admin.getByRole('checkbox', {name: label, exact: true});
    if (enabled) await cb.check();
    else await cb.uncheck();
  }
  await admin.getByRole('textbox', {name: 'Configuration change reason', exact: true}).fill(reason);
  await admin.getByRole('button', {name: 'Submit configuration proposal'}).click();
  await expect(admin.getByRole('status').filter({hasText: 'Proposal saved'})).toBeVisible();
  await admin.getByRole('textbox', {name: 'Publication approval reason', exact: true}).fill(approval);
  await expect(admin.getByRole('button', {name: /Publish revision/}).last()).toBeDisabled();
  await publishByIndependentOwner(admin,approval);
}

test('Geofence editor, soft client ray-cast warning, and interactive/vector observation map', async ({browser}) => {
  seedOwner();
  const aCtx = await browser.newContext();
  const rCtx = await browser.newContext({
    geolocation: {latitude: 22.25, longitude: 85.5, accuracy: 20},
    permissions: ['geolocation'],
  });
  const revCtx = await browser.newContext();
  const ownerCtx = await browser.newContext();
  const admin = await aCtx.newPage();
  const reporter = await rCtx.newPage();
  const reviewer = await revCtx.newPage();
  const owner2 = await ownerCtx.newPage();
  let published = false;

  try {
    await login(admin, 'admin');
    await admin.getByRole('link', {name: 'Settings', exact: true}).click();
    await publishMapAndPriority(admin, true, 'Enable map and priority for geofence test', 'Approve map and priority');
    published = true;

    // Load Joda-Barbil demo corridor & sensitive places
    await admin.getByRole('button', {name: /Load Joda–Barbil demo corridor/}).click();
    await expect(admin.getByRole('status').filter({hasText: /Synthetic Joda-Barbil demo corridor/})).toBeVisible();
    await expect(admin.getByRole('heading', {name: 'Registered sensitive places (3)'})).toBeVisible();

    // Reporter gets soft outside-boundary notice without blocking submission
    await login(reporter, 'reporter');
    await expect(reporter.locator('.field-checklist').getByText('Prepared', {exact: true})).toBeVisible();
    await reporter.getByRole('button', {name: 'No photo / unsafe to capture'}).click();
    await reporter.getByRole('button', {name: 'Use GPS', exact: true}).click();
    await expect(reporter.getByText(/Outside configured site boundary/)).toBeVisible();
    await reporter.getByLabel(/Landmark/).fill('Outside corridor test point');
    await reporter.getByRole('button', {name: 'Save report on this device'}).click();
    await expect(reporter).toHaveURL(/\/app\/reports\//);
    await reporter.getByRole('button', {name: 'Sync now', exact: true}).click();
    await expect(reporter.getByRole('heading', {name: 'Report received', exact: true})).toBeVisible();

    // Reviewer opens Observation map, verifies geofence bar & offline vector toggle
    await login(reviewer, 'reviewer');
    await reviewer.getByRole('link', {name: 'Map', exact: true}).click();
    await expect(reviewer.getByRole('heading', {name: 'Observation map', exact: true})).toBeVisible();
    await expect(reviewer.getByText('Corridor: Configured (500m buffer)')).toBeVisible();
    await expect(reviewer.getByText('Sensitive places: 3')).toBeVisible();
    await expect(reviewer.locator('.leaflet-map, .observation-map')).toBeVisible();

    await reviewer.getByRole('button', {name: 'Use offline vector view'}).click();
    await expect(reviewer.locator('svg.observation-map path.geofence-polygon')).toHaveCount(1);
    await expect(reviewer.locator('svg.observation-map a circle').first()).toBeVisible();

    // Dual control (#39): the creator cannot verify their own place; a second owner can.
    await admin.goto('/console/settings');
    await expect(admin.getByRole('heading', {name: 'Synthetic Barbil Health Sub-Centre'})).toBeVisible();
    await expect(admin.getByRole('button', {name: /^Verify Synthetic/})).toHaveCount(0);
    await login(owner2, 'reviewer2');
    await owner2.goto('/console/settings');
    await owner2.getByLabel('Geofence review reason').fill('Checked against district health facility list');
    await owner2.getByRole('button', {name: 'Verify Synthetic Barbil Health Sub-Centre'}).click();
    await expect(owner2.getByRole('status').filter({hasText: 'Synthetic Barbil Health Sub-Centre verified.'})).toBeVisible();

    await admin.reload();
    await admin.getByLabel('Buffer zone radius (meters)').fill('750');
    await admin.getByLabel('Boundary update reason').fill('Widen buffer after monitoring review');
    await admin.getByRole('button', {name: 'Propose site boundary'}).click();
    await expect(admin.getByRole('status').filter({hasText: 'Another configuration owner must approve'})).toBeVisible();
    // Wait until the reloaded list renders the proposer's own card before asserting it has no Approve action.
    await expect(admin.getByRole('button', {name: 'Withdraw proposal'})).toBeVisible();
    await expect(admin.getByRole('button', {name: 'Approve proposal'})).toHaveCount(0);

    await owner2.reload();
    await owner2.getByLabel('Geofence review reason').fill('Buffer agreed with site owner');
    await owner2.getByRole('button', {name: 'Approve proposal'}).click();
    await expect(owner2.getByRole('status').filter({hasText: 'Geofence proposal approved.'})).toBeVisible();
    await admin.reload();
    await expect(admin.getByLabel('Buffer zone radius (meters)')).toHaveValue('750');
    await expect(admin.getByText(/Set boundary \(750 m buffer\).* · approved/)).toBeAttached();
  } finally {
    try {
      clearGeofence();
    } catch (e) {
      console.error('Geofence DB cleanup failed:', e);
    }
    try {
      if (published) {
        await admin.goto('/console/settings');
        await publishMapAndPriority(admin, false, 'Restore default-off tools', 'Restore approved defaults');
      }
    } catch (e) {
      console.error('Geofence config cleanup failed:', e);
    } finally {
      await aCtx.close();
      await rCtx.close();
      await revCtx.close();
      await ownerCtx.close();
    }
  }
});
