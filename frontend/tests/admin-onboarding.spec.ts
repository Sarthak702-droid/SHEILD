import {test,expect,devices} from '@playwright/test';
import {getDemoAccounts,loginDemoUser} from './fixtures';

for(const mobile of [false,true])test(`Role portal routes all five assigned roles on ${mobile?'mobile':'desktop'}`,async({browser})=>{
 const password=getDemoAccounts().password;
 for(const [name,role,destination] of [['reporter','reporter','/app/report'],['inspector','inspector','/app/tasks'],['contractor','contractor','/app/tasks'],['reviewer','reviewer','/console/review'],['admin','tenant_admin','/console/access']]){
  const context=await browser.newContext(mobile?devices['Pixel 7']:{viewport:{width:1440,height:900}});const page=await context.newPage();
  try{await page.goto(role==='tenant_admin'?'/admin/login':'/login');if(role!=='tenant_admin')await page.getByLabel('Sign in as',{exact:true}).selectOption(role);else await expect(page.getByRole('heading',{name:'Administrator sign in',exact:true})).toBeVisible();
   await page.getByLabel('Identifier',{exact:true}).fill(name+'@shield.demo');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(destination);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await context.close();}
 }
});

test('Admin separation rejects an operational account and public admin registration',async({page})=>{
 await page.goto('/admin/signup');await expect(page.getByRole('heading',{name:'Administrator access',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Create account',exact:true})).toHaveCount(0);
 await page.goto('/admin/login');await page.getByLabel('Identifier',{exact:true}).fill('reporter@shield.demo');await page.getByLabel('Password',{exact:true}).fill(getDemoAccounts().password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'no active Tenant admin access'})).toBeVisible();await expect(page).toHaveURL('/admin/login');
 const response=await page.request.get('/api/v1/access?site_id=00000000-0000-0000-0000-000000000000');expect([401,403]).toContain(response.status());
});

for(const code of [1,2,3])test(`GPS diagnostics explains browser failure ${code}`,async({page})=>{
 await page.addInitScript(code=>{Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok:unknown,error:(e:{code:number})=>void)=>error({code})}});},code);
 await loginDemoUser(page,'reporter');await page.getByRole('button',{name:'Use GPS',exact:true}).click();await expect(page.getByRole('alert')).toContainText(code===1?'permission is blocked':code===2?'could not determine':'timed out');
});

test('GPS diagnostics shows a missing boundary with a successful device location',async({browser})=>{
 const context=await browser.newContext({geolocation:{latitude:22.02463,longitude:85.42370,accuracy:20},permissions:['geolocation']});const page=await context.newPage();
 try{await loginDemoUser(page,'reporter');await page.getByRole('button',{name:'Use GPS',exact:true}).click();await expect(page.getByText('Geofencing is unavailable because this site has no usable boundary on this device.',{exact:false})).toBeVisible();await expect(page.getByText('Approximate device location ±20 m. Source: GPS.',{exact:false})).toBeVisible();}finally{await context.close();}
});
