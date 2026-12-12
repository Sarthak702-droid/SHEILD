import {test,expect,type Page,type Browser,type BrowserContext} from '@playwright/test';
import fs from 'node:fs';
import {getAccount as account,getDemoAccounts,getTestPhotoBytes} from './fixtures';
test.beforeAll(()=>{getDemoAccounts()});
const base=process.env.SHIELD_TEST_URL||'http://127.0.0.1:4180';
const invalid={name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('Invalid PNG bytes for synthetic recovery test')};
async function login(page:Page,name='reporter'){await page.goto('/login');await page.getByLabel('Identifier',{exact:true}).fill(name+'@shield.demo');await page.getByLabel('Password',{exact:true}).fill(getDemoAccounts().password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL('/dashboard');await page.getByRole('link',{name:'Open my workspace',exact:true}).click();await expect(page).not.toHaveURL('/dashboard')}
async function rows(page:Page,table:string){return page.evaluate(async(table)=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('shield-field-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return new Promise<any[]>((resolve,reject)=>{const r=db.transaction(table).objectStore(table).getAll();r.onsuccess=()=>{db.close();resolve(r.result)};r.onerror=()=>reject(r.error)})},table)}
async function send(c:BrowserContext,route:string,data:any){const s=(await (await c.request.get(base+'/api/v1/session')).json()).data;const response=await c.request.post(base+'/api/v1'+route,{data,headers:{Origin:base,'X-CSRF-Token':s.csrf_token,'Idempotency-Key':crypto.randomUUID()}});expect(response.ok(),route).toBeTruthy();return (await response.json()).data}
async function fixture(browser:Browser,mitigation=false){
 const contexts:BrowserContext[]=[];
 async function actor(name:string){const c=await browser.newContext({baseURL:base});contexts.push(c);const r=await c.request.post('/api/v1/session/login',{data:{identifier:name+'@shield.demo',password:getDemoAccounts().password},headers:{Origin:base}});expect(r.ok()).toBeTruthy();return c}
 const reporter=await actor('reporter'),reviewer=await actor('reviewer'),inspector=await actor('inspector');
 const s=(await (await reporter.request.get('/api/v1/session')).json()).data;const site_id=s.memberships.find((m:any)=>m.role==='reporter').site_id;
 const report=await send(reporter,'/reports',{client_report_id:crypto.randomUUID(),site_id,observed_at:new Date().toISOString(),landmark_text:'SYNTHETIC remaining M0 '+Date.now()});
 let state=await send(reviewer,'/cases/'+report.case_id+'/review',{expected_version:1,decision:'accept_for_inspection',visual_relevance:'uncertain',note:'Synthetic safe inspection requested.'});
 let task=await send(reviewer,'/cases/'+report.case_id+'/assign',{expected_version:state.case_version,assignee_id:account('inspector').id,due_at:new Date(Date.now()+3600000).toISOString(),instructions:'Inspect from a safe permitted position.'});
 if(mitigation){state=await send(inspector,'/tasks/'+task.task_id+'/inspections',{expected_version:1,finding:'visible_dust_observed',visited_at:new Date().toISOString(),note:'Synthetic visit observation.'});task=await send(reviewer,'/cases/'+report.case_id+'/mitigation-tasks',{expected_version:state.case_version,assignee_id:account('contractor').id,due_at:new Date(Date.now()+3600000).toISOString(),instructions:'Record an approved synthetic action.',action_type:'road_cleaning_recorded'})}
 return {report,task,reporter,reviewer,inspector,close:async()=>{for(const c of contexts)await c.close()}};
}

test('E13/E14: draft receipts resume editing offline and record actual refresh time',async({page,context})=>{
 await login(page);await expect(page.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();await context.setOffline(true);await page.getByRole('button',{name:'No photo / unsafe to capture'}).click();const landmark='SYNTHETIC resumable draft '+Date.now();await page.getByRole('textbox',{name:/Landmark/}).fill(landmark);await page.getByRole('textbox',{name:/What did you observe/}).fill('Keep this note through local receipt recovery.');await expect(page.getByText('Draft saved on this device. Not received yet.',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'My reports',exact:true}).click();await page.getByRole('link').filter({hasText:landmark}).click();await expect(page.getByRole('heading',{name:'Draft on this device',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Sync now',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Continue editing'}).click();await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.getByRole('textbox',{name:/What did you observe/})).toHaveValue('Keep this note through local receipt recovery.');
 await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page).toHaveURL(/\/app\/reports\//);const receipt=page.url();await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Pending evidence remains'})).toBeVisible();
 await context.setOffline(false);await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByRole('heading',{name:'Report received',exact:true})).toBeVisible();await expect.poll(async()=>!!(await rows(page,'drafts')).find(d=>d.id===receipt.split('/').pop())?.refreshed_at).toBe(true);
 const before=(await rows(page,'drafts')).find(d=>d.id===receipt.split('/').pop());await page.getByRole('button',{name:'Refresh disposition'}).click();await expect.poll(async()=>(await rows(page,'drafts')).find(d=>d.id===before.id)?.refreshed_at).not.toBe(before.refreshed_at);expect(page.url()).toBe(receipt);
});

test('E04/E05/E14: rejected source replacement keeps one report and exposes a private original download',async({page,context,browser})=>{
 const good=getTestPhotoBytes();await login(page);await expect(page.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();await page.locator('input[type=file]').setInputFiles([invalid,{name:'keep-pending.png',mimeType:'image/png',buffer:good}]);await page.getByRole('button',{name:'Continue',exact:true}).click();await context.setOffline(true);await page.getByRole('textbox',{name:/Landmark/}).fill('SYNTHETIC source replacement '+Date.now());await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page).toHaveURL(/\/app\/reports\//);const client=page.url().split('/').pop();
 await context.setOffline(false);await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByRole('heading',{name:'Report received',exact:true})).toBeVisible();await expect(page.getByLabel('Replace rejected or expired photos')).toBeVisible();await page.getByLabel('Replace rejected or expired photos').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:good});await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByText('Photo received',{exact:true}).first()).toBeVisible();
 await expect.poll(async()=>(await rows(page,'outbox')).length).toBe(0);const own=(await (await context.request.get('/api/v1/reports?client_report_id='+client)).json()).data;expect(own).toHaveLength(1);expect(own[0].media.some((m:any)=>m.state==='rejected')).toBe(true);expect(own[0].media.filter((m:any)=>m.state==='ready')).toHaveLength(2);
 const reviewer=await browser.newContext({baseURL:base});try{const p=await reviewer.newPage();await login(p,'reviewer');await p.goto('/console/cases/'+own[0].case_id);await p.getByRole('button',{name:'Get original photo',exact:true}).first().click();const link=p.getByRole('link',{name:'Download original photo',exact:true});await expect(link).toBeVisible();const [download]=await Promise.all([p.waitForEvent('download'),link.click()]);const file=await download.path();expect(file).toBeTruthy();expect(fs.readFileSync(file!)).toEqual(good)}finally{await reviewer.close()}
});

test('E04/E06: rejected action proof can be replaced and a failed closure retry never resubmits the accepted action',async({page,context,browser})=>{
 const f=await fixture(browser,true);try{
  await login(page,'contractor');await page.goto('/app/tasks/'+f.task.task_id);await expect(page.getByRole('heading',{name:'Record approved action'})).toBeVisible();await page.getByRole('textbox',{name:'Observation / action note'}).fill('Synthetic approved action with replacement proof.');await page.locator('input[type=file]').setInputFiles(invalid);await page.getByRole('button',{name:'Save result on this device'}).click();await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByLabel('Replace rejected or expired task proof')).toBeVisible();
  await page.getByLabel('Replace rejected or expired task proof').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:getTestPhotoBytes()});let actions=0,closures=0;
  await context.route('**/api/v1/tasks/*/actions',route=>{actions++;return route.continue()});await context.route('**/api/v1/cases/*/closure-requests',route=>{closures++;return closures===1?route.fulfill({status:503,contentType:'application/problem+json',body:JSON.stringify({detail:'Synthetic closure interruption'})}):route.continue()});
  await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByText(/Result recorded; review request pending/)).toBeVisible();expect(actions).toBe(1);const saved=(await rows(page,'outbox'))[0];expect(saved.result).toBeTruthy();await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByText('No queued operations',{exact:true})).toBeVisible();expect(actions).toBe(1);expect(closures).toBe(2);
  const view=(await (await f.reviewer.request.get('/api/v1/cases/'+f.report.case_id)).json()).data;expect(view.status).toBe('closure_review');expect(view.results.filter((r:any)=>r.kind==='action')).toHaveLength(1);await send(f.reviewer,'/cases/'+f.report.case_id+'/closure-decision',{expected_version:view.version,decision:'approve',reason:'Independent review of the replacement evidence.'});
 }finally{await f.close()}
});

test('E06/E14: stale task intent is retained and deliberately reconciled after reviewer rework',async({page,context,browser})=>{
 const f=await fixture(browser);try{
  await login(page,'inspector');await page.goto('/app/tasks/'+f.task.task_id);await expect(page.getByRole('heading',{name:'Record inspection'})).toBeVisible();await context.setOffline(true);const note='Synthetic saved intent to compare after rework';await page.getByRole('textbox',{name:'Observation / action note'}).fill(note);await page.getByRole('button',{name:'Save result on this device'}).click();const original=(await rows(page,'outbox'))[0];
  const other=await send(f.inspector,'/tasks/'+f.task.task_id+'/inspections',{expected_version:1,finding:'not_observed_during_visit',visited_at:new Date().toISOString(),note:'Synthetic visit from another signed-in browser.'});const request=await send(f.inspector,'/cases/'+f.report.case_id+'/closure-requests',{expected_version:other.case_version,outcome:'not_observed_during_visit',note:'Independent review requested.'});await send(f.reviewer,'/cases/'+f.report.case_id+'/closure-decision',{expected_version:request.case_version,decision:'request_rework',reason:'Revisit and compare the saved observation.'});
  await context.setOffline(false);await expect(page.getByRole('button',{name:'Review and revise saved task intent'})).toBeVisible();await page.getByRole('button',{name:'Review and revise saved task intent'}).click();await expect(page.getByRole('heading',{name:'Record inspection'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Observation / action note'})).toHaveValue(note);
  const archive=(await rows(page,'meta')).find(m=>m.key.endsWith(':'+original.id));expect(archive.value.payload).toEqual(original.payload);await page.getByRole('button',{name:'Save result on this device'}).click();const revised=(await rows(page,'outbox'))[0];expect(revised.id).not.toBe(original.id);expect(revised.payload.expected_version).toBe(3);await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByText('No queued operations',{exact:true})).toBeVisible();
  const view=(await (await f.reviewer.request.get('/api/v1/cases/'+f.report.case_id)).json()).data;expect(view.status).toBe('inspected');expect(view.results).toHaveLength(2);expect(view.events.some((e:any)=>e.event_type==='closure_request_rework')).toBe(true);
 }finally{await f.close()}
});

test('E05: an older queue request cannot overwrite a newer case-state filter',async({page,context,browser})=>{
 // Create the closed case this test filters for, so it does not depend on earlier tests.
 const f=await fixture(browser);
 try{
  const inspected=await send(f.inspector,'/tasks/'+f.task.task_id+'/inspections',{expected_version:1,finding:'not_observed_during_visit',visited_at:new Date().toISOString(),note:'Synthetic visit; not observed at the recorded time.'});
  const requested=await send(f.inspector,'/cases/'+f.report.case_id+'/closure-requests',{expected_version:inspected.case_version,outcome:'not_observed_during_visit',note:'Synthetic timed finding, not safe air.',evidence_media_ids:[]});
  await send(f.reviewer,'/cases/'+f.report.case_id+'/closure-decision',{expected_version:requested.case_version,decision:'approve',reason:'Synthetic independent closure for the queue filter test.'});
 }finally{await f.close()}
 // The queue's first load uses the default Active cases filter.
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);let held=false;let complete!:()=>void;const completed=new Promise<void>(resolve=>complete=resolve);
 await context.route('**/api/v1/cases?*',async route=>{const url=new URL(route.request().url());if(url.searchParams.get('status')==='active'&&!held){held=true;const result=await route.fetch();await gate;await route.fulfill({response:result});complete();return}return route.continue()});
 try{await login(page,'reviewer');await expect.poll(()=>held).toBe(true);await page.getByRole('combobox',{name:'Case state',exact:true}).selectOption('closed');await expect(page.locator('.queue-row').first()).toBeVisible();const response=page.waitForResponse(r=>r.url().includes('/api/v1/cases?')&&new URL(r.url()).searchParams.get('status')==='active');release();await completed;await (await response).finished();await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await expect.poll(async()=>{const states=await page.locator('.queue-row>div:nth-child(3) .tag').allTextContents();return states.length>0&&states.every(s=>s==='Closed')}).toBe(true)}finally{release()}
});

test('E05/E14: reviewer asks the reporter a question and the in-app reply returns the case to review',async({page,context,browser})=>{
 await login(page);const s=(await (await context.request.get('/api/v1/session')).json()).data;const site_id=s.memberships.find((m:any)=>m.role==='reporter').site_id;
 const landmark='SYNTHETIC information request '+Date.now();const report=await send(context,'/reports',{client_report_id:crypto.randomUUID(),site_id,observed_at:new Date().toISOString(),landmark_text:landmark});
 const reviewer=await browser.newContext({baseURL:base});try{
  const p=await reviewer.newPage();await login(p,'reviewer');await p.goto('/console/cases/'+report.case_id);
  await p.getByLabel('Decision').selectOption('needs_information');await p.getByRole('textbox',{name:/Review note/}).fill('Location unclear; asking the reporter.');
  await p.getByRole('button',{name:'Save human review'}).click();await expect(p.getByText('Write the question the reporter will see.')).toBeVisible();
  await p.getByRole('textbox',{name:/Question for the reporter/}).fill('Which side of the road was the dust on?');await p.getByRole('button',{name:'Save human review'}).click();
  await expect(p.getByRole('heading',{name:'Questions to the reporter'})).toBeVisible();await expect(p.getByText(/^Waiting for the reporter\. You can still/)).toBeVisible();
  await expect(p.getByLabel('Decision').locator('option[value=needs_information]')).toHaveCount(0);
  await page.goto('/app/reports');await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByRole('link').filter({hasText:landmark}).click();await page.getByRole('button',{name:'Refresh disposition'}).click();
  await expect(page.getByRole('heading',{name:'Question from the reviewer'})).toBeVisible();await expect(page.getByText('Which side of the road was the dust on?')).toBeVisible();
  await page.getByRole('textbox',{name:'Your reply'}).fill('North side, near the culvert.');await page.getByRole('button',{name:'Send reply'}).click();
  await expect(page.getByText(/Your reply was received .*North side, near the culvert\..*back under review/)).toBeVisible();await expect(page.getByRole('button',{name:'Send reply'})).toHaveCount(0);
  await p.reload();await expect(p.getByText('North side, near the culvert.')).toBeVisible();await expect(p.getByLabel('Decision').locator('option[value=accept_for_inspection]')).toHaveCount(1);
 }finally{await reviewer.close()}
});

test('E14 (#12): blocked closure-request after accepted task result recovers without duplicating result',async({page,context,browser})=>{
 const f=await fixture(browser);
 try{
  await login(page,'inspector');
  await page.goto('/app/tasks/'+f.task.task_id);
  await expect(page.getByRole('heading',{name:'Record inspection'})).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel('Visit finding').selectOption('not_observed_during_visit');
  await page.getByRole('textbox',{name:'Observation / action note'}).fill('Offline visit before concurrent case edit');
  await page.getByRole('button',{name:'Save result on this device'}).click();
  await expect(page.getByText('Sync centre')).toBeVisible();
  // Bump case.version once the task result lands, before closure-requests executes, by intercepting closure-requests with 409 once.
  let intercepted=false;
  await context.route('**/api/v1/cases/*/closure-requests',async route=>{
   if(!intercepted){
    intercepted=true;
    // Simulate a concurrent server-side case version bump after result succeeded.
    const view=await (await f.reviewer.request.get('/api/v1/cases/'+f.report.case_id)).json();
    await send(f.reviewer,'/cases/'+f.report.case_id+'/location-correction',{expected_version:view.data.version,longitude:85.381,latitude:22.101,accuracy_m:20,reason:'Concurrent location correction bumping version'});
   }
   await route.continue();
  });
  await context.setOffline(false);
  await page.getByRole('button',{name:'Sync now',exact:true}).click();
  await expect(page.getByRole('button',{name:'Refresh case version and retry review request'})).toBeVisible();
  await page.getByRole('button',{name:'Refresh case version and retry review request'}).click();
  await expect(page.getByText('No queued operations',{exact:true})).toBeVisible();
  const finalCase=(await (await f.reviewer.request.get('/api/v1/cases/'+f.report.case_id)).json()).data;
  expect(finalCase.status).toBe('closure_review');
  expect(finalCase.results).toHaveLength(1);
 }finally{await f.close()}
});

test('E03: cross-tab sign-out immediately clears evidence from other open tabs',async({page,context})=>{
 await login(page);
 const s=(await (await context.request.get('/api/v1/session')).json()).data;
 const site_id=s.memberships.find((m:any)=>m.role==='reporter').site_id;
 const landmark='SYNTHETIC cross-tab signout '+Date.now();
 const r=await send(context,'/reports',{client_report_id:crypto.randomUUID(),site_id,observed_at:new Date().toISOString(),landmark_text:landmark});
 const tabB=await context.newPage();
 await tabB.goto('/app/reports');
 await tabB.getByRole('button',{name:'Refresh',exact:true}).click();
 await tabB.getByRole('link').filter({hasText:landmark}).click();
 await expect(tabB.getByRole('heading',{name:landmark})).toBeVisible();
 await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await expect(page).toHaveURL('/login');
 await expect(tabB).toHaveURL('/login');
 await expect(tabB.getByRole('heading',{name:landmark})).toHaveCount(0);
});
