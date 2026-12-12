import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {root,assertDisposableLocalAdminDb,getDemoAccounts,loginDemoUser as login} from './fixtures';
import path from 'node:path';

test('sensor demo: dust spike, fouling, maintenance and mobile strip',async({browser})=>{
  assertDisposableLocalAdminDb();
  execFileSync(path.join(root,'.venv/bin/python'),['scripts/enable_demo_features.py'],{cwd:root});
  execFileSync(path.join(root,'.venv/bin/python'),['-c',`import os,psycopg
with psycopg.connect(os.environ['ADMIN_DATABASE_URL']) as c:
 c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) SELECT tenant_id,user_id,site_id,'hardware_partner' FROM memberships WHERE role='contractor' ON CONFLICT DO NOTHING")
 c.execute("INSERT INTO hardware_partners(tenant_id,site_id,user_id,amc_active,amc_reference,updated_by) SELECT tenant_id,site_id,user_id,true,'BROWSER TEST AMC',user_id FROM memberships WHERE role='contractor' ON CONFLICT DO NOTHING")`],{cwd:root});
  const adminContext=await browser.newContext(),reviewContext=await browser.newContext(),partnerContext=await browser.newContext();
  const admin=await adminContext.newPage(),review=await reviewContext.newPage(),partner=await partnerContext.newPage();
  try{
    await login(admin,'admin');
    const session=(await (await admin.request.get('/api/v1/session')).json()).data;
    const site=session.memberships[0].site_id;
    const reporter=getDemoAccounts().accounts.find(a=>a.role==='reporter')!;
    const enrollment=await admin.request.post(`/api/v1/sites/${site}/sensors`,{headers:{Origin:process.env.SHIELD_TEST_URL!,'X-CSRF-Token':session.csrf_token},data:{name:'Joda stage virtual sensor',reporter_id:reporter.id,source:'virtual_open_meteo'}});
    expect(enrollment.ok()).toBeTruthy();const device=(await enrollment.json()).data;
    const base=Date.now()-80000;
    const reading=async(index:number)=>{
      const response=await admin.request.post('/api/v1/ingest/telemetry',{headers:{'X-Device-Key':device.device_key},data:{id:crypto.randomUUID(),site_id:site,device_id:device.device_id,latitude:22.0225,longitude:85.4251,pm25:45,pm10:340,recorded_at:new Date(base+index*15000).toISOString(),source_time:new Date().toISOString(),simulated_event:index===4?'clog':'spike'}});
      expect(response.ok()).toBeTruthy();return (await response.json()).data;
    };
    await reading(0);
    await login(review,'reviewer');const strip=review.getByRole('region',{name:'Live Corridor Sensors'});
    await expect(strip.getByText('Dust Spike',{exact:true})).toBeVisible();
    await review.getByRole('link',{name:'Map',exact:true}).click();
    await expect(strip.getByText('Dust Spike',{exact:true})).toBeVisible();
    await review.screenshot({path:path.join(root,'.runtime/sensor-demo-desktop.png'),fullPage:true});
    for(let i=1;i<4;i++)await reading(i);
    const fault=await reading(4);expect(fault.event.task_id).toBeTruthy();expect(fault.event.case_id).toBeNull();
    await expect(strip.getByText('Needs Cleaning',{exact:true})).toBeVisible({timeout:20000});
    await review.setViewportSize({width:360,height:800});
    expect(await review.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await review.screenshot({path:path.join(root,'.runtime/sensor-demo-mobile.png'),fullPage:true});
    await login(partner,'contractor');await partner.goto('/app/tasks/'+fault.event.task_id);
    await expect(partner.getByRole('heading',{name:'Sensor maintenance',exact:true})).toBeVisible();
    await partner.getByLabel('Maintenance notes').fill('Cleaned inlet and checked enclosure; awaiting readings.');
    await partner.getByRole('button',{name:'Record maintenance',exact:true}).click();
    await expect(partner.getByText(/Status: accepted/)).toBeVisible();
  }finally{await adminContext.close();await reviewContext.close();await partnerContext.close()}
});
