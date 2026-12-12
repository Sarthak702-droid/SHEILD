import {test,expect} from '@playwright/test';
import {getDemoAccounts,getTestPhotoPath,loginDemoUser as login} from './fixtures';
test.beforeAll(()=>{getDemoAccounts()});
test('E01: server-resolved routes and denied URL access for every seeded role',async({browser})=>{
 for(const [actor,route] of [['reporter','/app/report'],['inspector','/app/tasks'],['contractor','/app/tasks'],['reviewer','/console/review'],['admin','/console/access'],['unconfigured','/dashboard']]){
  const ctx=await browser.newContext();const page=await ctx.newPage();try{
   await login(page,actor);await expect(page).toHaveURL(route);
   if(actor==='admin')await expect(page.getByRole('heading',{name:'Site access',exact:true})).toBeVisible();
   else if(actor==='unconfigured'){await expect(page.getByRole('heading',{name:'Your dashboard',exact:true})).toBeVisible();await expect(page.getByRole('link',{name:'Open my workspace',exact:true})).toHaveCount(0);await page.goto('/console/review');await expect(page.getByRole('heading',{name:'Access not configured',exact:true})).toBeVisible();expect((await page.request.get('/api/v1/cases?site_id='+crypto.randomUUID())).status()).toBe(403)}
   else if(actor!=='reviewer'){await page.goto('/console/review');await expect(page.getByRole('heading',{name:'This page is not available'})).toBeVisible()}
  }finally{await ctx.close()}
 }
});
test('E02: immediate Help navigation retains the latest note, GPS and photo offline',async({page,context})=>{
 await login(page);await expect(page.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();
 await context.grantPermissions(['geolocation']);await context.setGeolocation({latitude:22.1,longitude:85.38,accuracy:15});
 await page.locator('input[type=file]').setInputFiles(getTestPhotoPath());await page.getByRole('button',{name:'Continue',exact:true}).click();await page.getByRole('button',{name:'Use GPS',exact:true}).click();await expect(page.getByText(/Approximate device location/)).toBeVisible();
 await context.setOffline(true);const note='SYNTHETIC immediate navigation '+Date.now();await page.getByLabel(/What did you observe/).fill(note);
 await page.getByRole('link',{name:'Safe capture & recovery help'}).click();await expect(page.getByRole('heading',{name:'Help for safe field work'})).toBeVisible();await page.getByRole('link',{name:'Report',exact:true}).click();await expect(page.getByAltText('Local evidence preview')).toBeVisible();await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.getByLabel(/What did you observe/)).toHaveValue(note);await expect(page.getByText(/Approximate device location/)).toBeVisible();
 await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page).toHaveURL(/\/app\/reports\//);await expect(page.getByRole('heading',{name:'Saved on this device',exact:true})).toBeVisible();await expect(page.getByText('Not received yet. Reconnect and use Sync now.',{exact:true})).toBeVisible();
});
test('E02: transaction abort never produces a receipt or partial outbox and retry keeps all input',async({page,context})=>{
 await login(page);await expect(page.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();await page.getByRole('button',{name:'No photo / unsafe to capture'}).click();await context.setOffline(true);
 const note='SYNTHETIC transaction rollback '+Date.now();await page.getByLabel(/Landmark/).fill('Fictional junction');await page.getByLabel(/What did you observe/).fill(note);await expect(page.getByText('Draft saved on this device. Not received yet.',{exact:true})).toBeVisible();
 await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;(window as any).restorePut=()=>{IDBObjectStore.prototype.put=original};IDBObjectStore.prototype.put=function(...args:any[]){if(this.name==='outbox')throw new DOMException('Injected full storage','QuotaExceededError');return original.apply(this,args as any)}});
 await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page.getByRole('alert')).toContainText('Could not save on this device');await expect(page).toHaveURL('/app/report');await expect(page.getByLabel(/What did you observe/)).toHaveValue(note);
 const state=await page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('shield-field-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return new Promise<any>((resolve)=>{const tx=db.transaction(['drafts','outbox'],'readonly');let drafts:any[],ops:any[];const a=tx.objectStore('drafts').getAll();a.onsuccess=()=>drafts=a.result;const b=tx.objectStore('outbox').getAll();b.onsuccess=()=>ops=b.result;tx.oncomplete=()=>{db.close();resolve({drafts,ops})}})});
 expect(state.ops).toHaveLength(0);expect(state.drafts.find((d:any)=>d.description===note).state).toBe('draft');
 await page.evaluate(()=>(window as any).restorePut());await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page).toHaveURL(/\/app\/reports\//);await page.waitForTimeout(450);await page.goto('/app/report');await page.getByRole('button',{name:'No photo / unsafe to capture'}).click();await expect(page.getByLabel(/What did you observe/)).toHaveValue('');
});
test('E02: missing location fails inline, invalid photos are explained, shell eviction clears readiness',async({page})=>{
 await login(page);await expect(page.locator('.field-checklist').getByText('Prepared',{exact:true})).toBeVisible();
 await page.locator('input[type=file]').setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('not an image')});await expect(page.getByRole('alert')).toContainText('JPEG/PNG');await expect(page.getByAltText('Local evidence preview')).toHaveCount(0);
 await page.getByRole('button',{name:'No photo / unsafe to capture'}).click();await page.getByLabel(/Landmark/).fill('   ');await page.getByRole('button',{name:'Save report on this device'}).click();await expect(page.getByRole('alert')).toContainText('Add a landmark or a usable location');await expect(page).toHaveURL('/app/report');
 for(const control of await page.locator('.field-content button,.field-content input,.field-content select,.field-content textarea').all()){const box=await control.boundingBox();if(box)expect(box.height).toBeGreaterThanOrEqual(48)}
 await page.evaluate(async()=>{for(const name of await caches.keys())if(name.startsWith('shield-shell-')){const cache=await caches.open(name);await cache.delete('/index.html')}window.dispatchEvent(new Event('online'))});await expect(page.locator('.field-checklist').getByText('Preparation needed',{exact:true})).toBeVisible();
});
