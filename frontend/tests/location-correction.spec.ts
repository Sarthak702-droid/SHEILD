import {test,expect,type Page} from '@playwright/test';
import fs from 'node:fs';import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../..');const credentials=JSON.parse(fs.readFileSync(path.join(root,'.runtime/demo-accounts.json'),'utf8'));
async function login(page:Page,name:string){await page.goto('/login');await page.getByLabel('Identifier',{exact:true}).fill(name+'@shield.demo');await page.getByLabel('Password',{exact:true}).fill(credentials.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).not.toHaveURL(/\/login$/)}
test('Audited correction survives a lost acknowledgement and retains original source coordinates',async({browser})=>{
 const reports=await browser.newContext(),reviews=await browser.newContext();
 try{
  const reporter=await reports.newPage();await login(reporter,'reporter');const session=(await (await reports.request.get('/api/v1/session')).json()).data;
  const created=await reports.request.post('/api/v1/reports',{headers:{Origin:new URL(reporter.url()).origin,'X-CSRF-Token':session.csrf_token,'Idempotency-Key':crypto.randomUUID()},data:{client_report_id:crypto.randomUUID(),site_id:session.memberships[0].site_id,observed_at:new Date().toISOString(),landmark_text:'SYNTHETIC location correction browser','location':{longitude:85,latitude:21,accuracy_m:10}}});expect(created.status()).toBe(201);const receipt=(await created.json()).data;
  const reviewer=await reviews.newPage();await login(reviewer,'reviewer');await reviewer.goto('/console/cases/'+receipt.case_id);await reviewer.getByText('Audited location correction',{exact:true}).click();
  await reviewer.getByLabel('Corrected longitude',{exact:true}).fill('85.02');await reviewer.getByLabel('Corrected latitude',{exact:true}).fill('21.01');await reviewer.getByLabel('Correction accuracy in metres (leave blank if unknown)',{exact:true}).fill('15');await reviewer.getByRole('textbox',{name:'Reason and location source',exact:true}).fill('Synthetic reviewed map landmark');
  reviewer.once('dialog',dialog=>dialog.dismiss());await reviewer.getByRole('link',{name:'Review queue',exact:true}).first().click();await expect(reviewer).toHaveURL('/console/cases/'+receipt.case_id);
  let lost=false;const keys:string[]=[];
  await reviews.route('**/api/v1/cases/'+receipt.case_id+'/location-correction',async route=>{keys.push(route.request().headers()['idempotency-key']);if(!lost){lost=true;const response=await route.fetch();expect(response.status()).toBe(201);return route.abort()}return route.continue()});
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByRole('alert')).toBeVisible();await expect(reviewer.getByRole('textbox',{name:'Reason and location source',exact:true})).toHaveValue('Synthetic reviewed map landmark');
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByText('Correction recorded. The original report is unchanged.',{exact:true})).toBeVisible();expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
  await expect(reviewer.getByText('21.00000, 85.00000',{exact:true})).toBeVisible();await expect(reviewer.getByText(/^21\.01000, 85\.02000/)).toBeVisible();
  const original=(await (await reports.request.get('/api/v1/reports/'+receipt.report_id)).json()).data;expect(original.location).toMatchObject({longitude:85,latitude:21});expect(original.accuracy_m).toBe(10);expect(original.location_corrections).toHaveLength(1);
 }finally{await Promise.all([reports.close(),reviews.close()])}
});

test('A stale correction keeps edits and retries with the refreshed case version',async({browser})=>{
 const reports=await browser.newContext(),reviews=await browser.newContext();
 try{
  const reporter=await reports.newPage();await login(reporter,'reporter');const session=(await (await reports.request.get('/api/v1/session')).json()).data;
  const created=await reports.request.post('/api/v1/reports',{headers:{Origin:new URL(reporter.url()).origin,'X-CSRF-Token':session.csrf_token,'Idempotency-Key':crypto.randomUUID()},data:{client_report_id:crypto.randomUUID(),site_id:session.memberships[0].site_id,observed_at:new Date().toISOString(),landmark_text:'SYNTHETIC correction conflict',location:{longitude:85,latitude:21,accuracy_m:10}}});expect(created.status()).toBe(201);const receipt=(await created.json()).data;
  const reviewer=await reviews.newPage();await login(reviewer,'reviewer');await reviewer.goto('/console/cases/'+receipt.case_id);await reviewer.getByText('Audited location correction',{exact:true}).click();
  await reviewer.getByLabel('Corrected longitude',{exact:true}).fill('85.02');await reviewer.getByLabel('Corrected latitude',{exact:true}).fill('21.02');await reviewer.getByRole('textbox',{name:'Reason and location source',exact:true}).fill('Original draft explanation');
  await reviews.route('**/api/v1/cases/'+receipt.case_id+'/location-correction',route=>route.fulfill({status:422,json:{detail:'Synthetic rejected correction'}}),{times:1});
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByRole('alert')).toContainText('Synthetic rejected correction');await reviewer.getByRole('textbox',{name:'Reason and location source',exact:true}).fill('Preserve this reviewed explanation');await expect(reviewer.getByRole('alert')).toHaveCount(0);
  const rs=(await (await reviews.request.get('/api/v1/session')).json()).data;
  const concurrent=await reviews.request.post('/api/v1/cases/'+receipt.case_id+'/location-correction',{headers:{Origin:new URL(reviewer.url()).origin,'X-CSRF-Token':rs.csrf_token,'Idempotency-Key':crypto.randomUUID()},data:{expected_version:1,longitude:85.01,latitude:21.01,reason:'Synthetic second reviewer correction'}});expect(concurrent.status()).toBe(201);
  const attempts:{key:string,version:number}[]=[];await reviews.route('**/api/v1/cases/'+receipt.case_id+'/location-correction',route=>{attempts.push({key:route.request().headers()['idempotency-key'],version:route.request().postDataJSON().expected_version});return route.continue()});
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByRole('alert')).toContainText('newer case version');
  let refreshFailed=false;
  await reviews.route('**/api/v1/cases/'+receipt.case_id,route=>{if(!refreshFailed){refreshFailed=true;return route.fulfill({status:503,json:{detail:'Synthetic refresh outage'}})}return route.continue()});
  await reviewer.getByRole('button',{name:'Refresh case version',exact:true}).click();await expect(reviewer.getByRole('alert').filter({hasText:'Synthetic refresh outage'})).toBeVisible();await expect(reviewer.getByRole('button',{name:'Refresh case version',exact:true})).toBeEnabled();
  await reviewer.getByRole('button',{name:'Refresh case version',exact:true}).click();await expect(reviewer.getByText(/case version 2/)).toBeVisible();await expect(reviewer.getByRole('textbox',{name:'Reason and location source',exact:true})).toHaveValue('Preserve this reviewed explanation');
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByText('Correction recorded. The original report is unchanged.',{exact:true})).toBeVisible();expect(attempts.map(a=>a.version)).toEqual([1,2]);expect(attempts[0].key).not.toBe(attempts[1].key);
 }finally{await Promise.all([reports.close(),reviews.close()])}
});


test('Stale proximity is cleared and a replacement requires explicit location verification',async({browser})=>{
 const reports=await browser.newContext(),reviews=await browser.newContext();
 try{
  const reporter=await reports.newPage();await login(reporter,'reporter');const session=(await (await reports.request.get('/api/v1/session')).json()).data;
  const created=await reports.request.post('/api/v1/reports',{headers:{Origin:new URL(reporter.url()).origin,'X-CSRF-Token':session.csrf_token,'Idempotency-Key':crypto.randomUUID()},data:{client_report_id:crypto.randomUUID(),site_id:session.memberships[0].site_id,observed_at:new Date().toISOString(),landmark_text:'SYNTHETIC stale proximity browser'}});expect(created.status()).toBe(201);const receipt=(await created.json()).data;
  // Mock only the optional context read/write contract; the case and managed UI remain real.
  await reviews.route('**/api/v1/session',async route=>{const response=await route.fetch();const json=await response.json();for(const m of json.data.memberships)m.features={...m.features,priority_rules:true};return route.fulfill({response,json})});
  const submitted:any[]=[];
  await reviews.route('**/api/v1/cases/'+receipt.case_id+'/priority',route=>{
   if(route.request().method()==='POST'){submitted.push(route.request().postDataJSON());return route.fulfill({json:{data:{id:crypto.randomUUID(),case_version:1}}})}
   return route.fulfill({json:{data:{band:'needs_review',score:null,lower:0,upper:100,rule_version:'inspection-v1',as_of:new Date().toISOString(),limitations:'Synthetic priority context',location_correction_id:crypto.randomUUID(),verified_distance_stale:true,components:{N:null},history:[{id:'old-review',created_at:new Date().toISOString(),reason:'Synthetic original-position review',inputs:{verified_distance_m:100,sensitive_place_source:'Old position source'}}]}}});
  });
  const reviewer=await reviews.newPage();await login(reviewer,'reviewer');await reviewer.goto('/console/cases/'+receipt.case_id);await reviewer.getByText('Review priority context and override',{exact:true}).click();
  await expect(reviewer.getByRole('spinbutton',{name:'Verified sensitive-place distance in meters',exact:true})).toHaveValue('');await expect(reviewer.getByRole('textbox',{name:'Sensitive-place source and verification',exact:true})).toHaveValue('');
  await reviewer.getByRole('combobox',{name:'Corroboration',exact:true}).selectOption('0.5');await reviewer.getByRole('textbox',{name:'Corroboration source',exact:true}).fill('Synthetic independent record');await reviewer.getByRole('textbox',{name:'Priority reason',exact:true}).fill('Update corroboration only');await reviewer.getByRole('button',{name:'Record priority review',exact:true}).click();await expect.poll(()=>submitted.length).toBe(1);expect(submitted[0].verified_distance_m).toBeNull();expect(submitted[0].sensitive_place_source).toBe('');
  await expect(reviewer.getByRole('textbox',{name:'Priority reason',exact:true})).toHaveValue('');await reviewer.getByRole('spinbutton',{name:'Verified sensitive-place distance in meters',exact:true}).fill('50');await reviewer.getByRole('textbox',{name:'Sensitive-place source and verification',exact:true}).fill('Rechecked corrected-position plan');await reviewer.getByRole('textbox',{name:'Priority reason',exact:true}).fill('Verify the corrected position');await expect(reviewer.getByRole('button',{name:'Record priority review',exact:true})).toBeDisabled();await reviewer.getByRole('checkbox',{name:'I have rechecked this distance and source for the corrected position.',exact:true}).check();await reviewer.getByRole('button',{name:'Record priority review',exact:true}).click();await expect.poll(()=>submitted.length).toBe(2);expect(submitted[1].verified_distance_m).toBe(50);
 }finally{await Promise.all([reports.close(),reviews.close()])}
});
