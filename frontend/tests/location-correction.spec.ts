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
  await reviewer.getByLabel('Corrected longitude',{exact:true}).fill('85.02');await reviewer.getByLabel('Corrected latitude',{exact:true}).fill('21.01');await reviewer.getByLabel('Correction accuracy in metres (leave blank if unknown)',{exact:true}).fill('15');await reviewer.getByLabel('Reason and location source',{exact:true}).fill('Synthetic reviewed map landmark');
  reviewer.once('dialog',dialog=>dialog.dismiss());await reviewer.getByRole('link',{name:'Review queue',exact:true}).first().click();await expect(reviewer).toHaveURL('/console/cases/'+receipt.case_id);
  let lost=false;const keys:string[]=[];
  await reviews.route('**/api/v1/cases/'+receipt.case_id+'/location-correction',async route=>{keys.push(route.request().headers()['idempotency-key']);if(!lost){lost=true;const response=await route.fetch();expect(response.status()).toBe(201);return route.abort()}return route.continue()});
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByRole('alert')).toBeVisible();await expect(reviewer.getByRole('textbox',{name:'Reason and location source',exact:true})).toHaveValue('Synthetic reviewed map landmark');
  await reviewer.getByRole('button',{name:'Record location correction',exact:true}).click();await expect(reviewer.getByText('Correction recorded. The original report is unchanged.',{exact:true})).toBeVisible();expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
  await expect(reviewer.getByText('21.00000, 85.00000',{exact:true})).toBeVisible();await expect(reviewer.getByText(/^21\.01000, 85\.02000/)).toBeVisible();
  const original=(await (await reports.request.get('/api/v1/reports/'+receipt.report_id)).json()).data;expect(original.location).toMatchObject({longitude:85,latitude:21});expect(original.accuracy_m).toBe(10);expect(original.location_corrections).toHaveLength(1);
 }finally{await reports.close();await reviews.close()}
});
