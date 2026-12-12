import {publishByIndependentOwner} from './helpers/configuration';
import {test,expect} from '@playwright/test';
import {assertDisposableLocalAdminDb,getDemoAccounts,loginDemoUser as login,seedConfigOwner,unseedConfigOwner} from './fixtures';
test.beforeAll(()=>{getDemoAccounts()});
test('P1 admin creates a local user with a selected role and audited reason',async({page})=>{
 await login(page,'admin');
 const name='Synthetic created browser user';
 await page.getByLabel('New user email',{exact:true}).fill('browser-p1-'+Date.now()+'@example.invalid');
 await page.getByLabel('New user name',{exact:true}).fill(name);
 await page.getByLabel('New user password',{exact:true}).fill('Synthetic-password-2026!');
 await page.getByLabel('New user role',{exact:true}).selectOption('inspector');
 await page.getByLabel('Account creation reason',{exact:true}).fill('Synthetic browser onboarding');
 await page.getByRole('button',{name:'Create user',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Account created'})).toBeVisible();
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
});
test('P1 owner publishes configuration; offline source retains its earlier revision',async({browser})=>{
 test.skip(!process.env.SHIELD_TEST_URL,'Use the disposable access-check runner.');
 const dbPath=assertDisposableLocalAdminDb();
 test.skip(dbPath==='/shield'&&process.env.SHIELD_ALLOW_SHARED_DB_TEST!=='1','Owner seeding requires a disposable local database (run python3 scripts/check_access.py --suite browser or point ADMIN_DATABASE_URL at a disposable loopback DB).');
 const seededOwner=seedConfigOwner();
 const admin=await browser.newContext(),field=await browser.newContext();const panel=await admin.newPage(),reporter=await field.newPage();
 try{
  await login(reporter,'reporter');await expect(reporter.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();await reporter.getByRole('button',{name:'No photo / unsafe to capture'}).click();await field.setOffline(true);await reporter.getByLabel(/Landmark/).fill('SYNTHETIC old revision '+Date.now());await reporter.getByRole('button',{name:'Save report on this device'}).click();await expect(reporter).toHaveURL(/\/app\/reports\//);
  await login(panel,'admin');await panel.getByRole('link',{name:'Settings',exact:true}).click();await panel.getByRole('textbox',{name:'Report categories',exact:true}).fill('custom_field = Custom field observation');await panel.getByRole('textbox',{name:'Configuration change reason',exact:true}).fill('Synthetic versioned configuration');await panel.getByRole('button',{name:'Submit configuration proposal'}).click();await expect(panel.getByRole('status').filter({hasText:'Proposal saved'})).toBeVisible();await panel.getByRole('textbox',{name:'Publication approval reason',exact:true}).fill('Site owner approves synthetic choices');await expect(panel.getByRole('button',{name:'Publish revision 2',exact:true})).toBeDisabled();await publishByIndependentOwner(panel,'Independent synthetic publication approval');
  await field.setOffline(false);await reporter.getByRole('button',{name:'Sync now',exact:true}).click();await expect(reporter.getByRole('heading',{name:'Report received',exact:true})).toBeVisible();
  await reporter.getByRole('button',{name:'Prepare for field',exact:true}).click();await expect(reporter.getByRole('status').filter({hasText:'Offline shell, configuration and allowed tasks prepared'})).toBeVisible();await reporter.getByRole('link',{name:'Report',exact:true}).click();await reporter.getByRole('button',{name:'No photo / unsafe to capture'}).click();await expect(reporter.locator('select').filter({has:reporter.locator('option[value="custom_field"]')})).toBeVisible();await reporter.getByLabel(/Landmark/).fill('SYNTHETIC new configuration');await reporter.getByRole('button',{name:'Save report on this device'}).click();await reporter.getByRole('button',{name:'Sync now',exact:true}).click();await expect(reporter.getByRole('heading',{name:'Report received',exact:true})).toBeVisible();
  await panel.setViewportSize({width:360,height:800});expect(await panel.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // Restore canonical defaults through the same audited owner workflow.
  await panel.getByRole('textbox',{name:'Report categories',exact:true}).fill('dust_event = Suspected dust event\nroad_condition = Road condition\nother = Other observation');await panel.getByRole('textbox',{name:'Configuration change reason',exact:true}).fill('Restore synthetic browser defaults');await panel.getByRole('button',{name:'Submit configuration proposal'}).click();await expect(panel.getByRole('status').filter({hasText:'Proposal saved'})).toBeVisible();await panel.getByRole('textbox',{name:'Publication approval reason',exact:true}).fill('Restore approved defaults');await expect(panel.getByRole('button',{name:'Publish revision 3',exact:true})).toBeDisabled();await publishByIndependentOwner(panel,'Independent synthetic publication approval');
 }finally{
  await admin.close();await field.close();
  try{unseedConfigOwner(seededOwner)}catch(e){console.error('Owner cleanup failed:',e)}
 }
});
