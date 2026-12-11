import {request,expect,type Page} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const base=process.env.SHIELD_TEST_URL||'http://127.0.0.1:4180';
const creds=JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname,'../../../.runtime/demo-accounts.json'),'utf8'));

export async function publishByIndependentOwner(page:Page,reason:string){
 const actor=(await (await page.request.get(base+'/api/v1/session')).json()).data;
 const site=actor.memberships.find((m:any)=>m.role==='tenant_admin').site_id;
 const config=(await (await page.request.get(base+'/api/v1/sites/'+site+'/configuration')).json()).data;
 const proposal=config.proposals.find((p:any)=>p.status==='pending'&&p.actor_id===actor.id);
 expect(proposal).toBeTruthy();
 const coordinator=await request.newContext({baseURL:base});
 try{
  const login=await coordinator.post('/api/v1/session/login',{data:{identifier:'reviewer2@shield.demo',password:creds.password},headers:{Origin:base}});
  expect(login.status()).toBe(200);
  const session=(await login.json()).data;
  const approved=await coordinator.post('/api/v1/sites/'+site+'/configuration/'+proposal.version+'/publish',{data:{expected_version:config.version,reason},headers:{Origin:base,'X-CSRF-Token':session.csrf_token,'Idempotency-Key':crypto.randomUUID()}});
  expect(approved.status(),await approved.text()).toBe(200);
 }finally{await coordinator.dispose()}
 await page.reload();await expect(page.getByText(new RegExp('Published revision '+proposal.version+'\\.'))).toBeVisible();
 return proposal.version as number;
}
