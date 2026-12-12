import {test,expect,type Page} from '@playwright/test';
import path from 'node:path';
const base=process.env.SHIELD_TEST_URL||'http://127.0.0.1:4180';
const actor='a1111111-1111-4111-8111-111111111111';
const site='b2222222-2222-4222-8222-222222222222';
const authUser='c3333333-3333-4333-8333-333333333333';
const session='d4444444-4444-4444-8444-444444444444';
const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken=(aal='aal1')=>encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:authUser,session_id:session,aal,aud:'authenticated',iss:base+'/_provider/auth/v1',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
async function stubProvider(page:Page,{assigned=true}={}){
 let authenticated=false;const calls:{url:string;body:any;authorization:string|undefined}[]=[];
 await page.route('**/api/v1/auth/config',route=>route.fulfill({json:{data:{mode:'supabase',url:base+'/_provider',publishable_key:'sb_publishable_fixture',google_enabled:true,email_enabled:true}}}));
 await page.route('**/_provider/auth/v1/**',async route=>{
  const request=route.request();let body:any;try{body=request.postDataJSON()}catch{}
  calls.push({url:request.url(),body,authorization:request.headers()['authorization']});
  if(request.url().includes('/authorize'))return route.fulfill({contentType:'text/html',body:'<p>Fixture provider consent</p>'});
  if(request.url().includes('/verify')&&body?.token!=='12345678')return route.fulfill({status:403,json:{code:'otp_expired',msg:'Token has expired or is invalid'}});
  if(request.url().includes('/token')||request.url().includes('/verify')){authenticated=true;return route.fulfill({json:{access_token:accessToken(),refresh_token:'fixture-refresh-token',expires_in:3600,token_type:'bearer',user:{id:authUser,aud:'authenticated',email:'invited@example.test',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{role:'reviewer'},identities:[],created_at:new Date().toISOString()}}})}
  return route.fulfill({json:{}});
 });
 await page.route('**/api/v1/session',route=>{
  const authorization=route.request().headers()['authorization'];
  if(!authenticated||!authorization?.startsWith('Bearer '))return route.fulfill({status:401,json:{detail:'Sign in to send.'}});
  if(!assigned)return route.fulfill({status:403,json:{detail:'Access not configured. Ask your SHIELD coordinator to assign your account to a site.'}});
  return route.fulfill({json:{data:{id:actor,identifier:'invited@example.test',display_name:'Fixture reporter',csrf_token:'fixture-csrf',memberships:[{site_id:site,site_name:'Fixture site',role:'reporter'}]}}});
 });
 await page.route('**/api/v1/bootstrap?**',route=>route.fulfill({json:{data:{site_id:site,expires_at:new Date(Date.now()+86400000).toISOString(),schema_version:1}}}));
 return calls;
}

async function requestCode(page:Page){
 await page.getByLabel('Email address',{exact:true}).fill('invited@example.test');
 await page.getByRole('button',{name:'Send sign-in code',exact:true}).click();
 await expect(page.getByLabel('Verification code',{exact:true})).toBeVisible();
}
async function enterCode(page:Page,code='12345678'){
 await page.getByLabel('Verification code',{exact:true}).fill(code);
 await page.getByRole('button',{name:'Verify and sign in',exact:true}).click();
}

test('Email OTP identity reaches its server-resolved reporter workspace without a password',async({page})=>{
 const calls=await stubProvider(page);await page.goto('/login');
 await expect(page.getByRole('button',{name:'Sign in with Google'})).toBeVisible();
 await expect(page.getByLabel('Password',{exact:true})).toHaveCount(0);
 await requestCode(page);await enterCode(page);await expect(page).toHaveURL('/dashboard');
 await expect(page.getByRole('heading',{name:'Your dashboard'})).toBeVisible();
 const verified=calls.find(call=>call.url.includes('/verify'));expect(verified?.body).toMatchObject({email:'invited@example.test',token:'12345678',type:'email'});
 expect(calls.some(call=>call.url.includes('grant_type=password'))).toBe(false);
 // User-editable metadata says reviewer; server permissions say reporter.
 await page.goto('/console/review');await expect(page.getByRole('heading',{name:'This page is not available'})).toBeVisible();
});

test('Google uses PKCE and exchanges its callback before opening a permitted workspace',async({page})=>{
 const calls=await stubProvider(page);await page.goto('/login');
 await page.getByRole('button',{name:'Sign in with Google'}).click();await expect(page).toHaveURL(/\/_provider\/auth\/v1\/authorize/);
 const authorization=new URL(page.url());expect(authorization.searchParams.get('provider')).toBe('google');expect(authorization.searchParams.get('code_challenge_method')).toBe('s256');
 expect(authorization.searchParams.get('redirect_to')).toBe(base+'/auth/callback');
 expect(authorization.searchParams.get('code_challenge')).toBeTruthy();expect(authorization.searchParams.get('prompt')).toBe('select_account');
 await page.goto('/auth/callback?code=fixture-single-use-code');await expect(page).toHaveURL('/dashboard');
 const exchange=calls.find(call=>call.url.includes('grant_type=pkce'));expect(exchange?.body.auth_code).toBe('fixture-single-use-code');expect(exchange?.body.code_verifier).toBeTruthy();
});

test('Local demo keeps Google in-app and preserves local account access',async({page})=>{
 const calls=await stubProvider(page);let local=false;let exchanges=0;
 await page.route('**/api/v1/auth/config',route=>route.fulfill({json:{data:{mode:'local',local_google_enabled:true,url:base+'/_provider',publishable_key:'sb_publishable_fixture',google_enabled:true}}}));
 await page.route('**/api/v1/session/google',async route=>{expect(route.request().headers()['authorization']).toContain('Bearer ');local=true;exchanges++;await route.fulfill({json:{data:{csrf_token:'local-csrf'}}})});
 await page.route('**/api/v1/session',route=>local?route.fulfill({json:{data:{id:actor,identifier:'reviewer@shield.demo',display_name:'Local reviewer',csrf_token:'local-csrf',memberships:[{site_id:site,site_name:'Sensor corridor',role:'reviewer',features:{priority_rules:true,observation_map:true}}]}}}):route.fulfill({status:401,json:{detail:'Sign in'}}));
 await page.route('**/api/v1/sites/*/telemetry/live',route=>route.fulfill({json:{data:{sensors:[],baseline:{available:false}}}}));
 await page.goto('/login');
 await page.getByRole('combobox',{name:'Sign in as'}).selectOption('reviewer');
 const google=page.getByRole('button',{name:'Sign in with Google',exact:true});await expect(google).toBeEnabled();
 await expect(page.getByRole('link',{name:'Sign in with Google',exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Identifier',{exact:true})).toBeVisible();
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await google.click();await expect(page).toHaveURL(/\/_provider\/auth\/v1\/authorize/);
 expect(new URL(page.url()).searchParams.get('redirect_to')).toBe(base+'/auth/callback');
 await page.goto('/auth/callback?code=fixture-local-google-code');await expect(page).toHaveURL('/console/review');
 expect(exchanges).toBe(1);expect(calls.some(c=>c.url.includes('grant_type=pkce'))).toBe(true);
 await expect(page.getByRole('heading',{name:'Live Corridor Sensors'})).toBeVisible();
});

test('Local Google MFA waits for a valid authenticator before issuing its local session',async({page})=>{
 const calls=await stubProvider(page);let local=false;let exchanges=0;
 const factorId='e5555555-5555-4555-8555-555555555555';
 const user={id:authUser,aud:'authenticated',email:'invited@example.test',factors:[{id:factorId,status:'verified',factor_type:'totp',friendly_name:'Demo authenticator'}]};
 await page.route('**/_provider/auth/v1/user',route=>route.fulfill({json:user}));
 await page.route('**/_provider/auth/v1/factors/**',route=>{if(route.request().url().endsWith('/challenge'))return route.fulfill({json:{id:'mfa-challenge',expires_at:Math.floor(Date.now()/1000)+300}});if(route.request().postDataJSON().code!=='123456')return route.fulfill({status:400,json:{msg:'Invalid code'}});return route.fulfill({json:{access_token:accessToken('aal2'),refresh_token:'mfa-refresh',expires_in:3600,token_type:'bearer',user}})});
 await page.route('**/api/v1/auth/config',route=>route.fulfill({json:{data:{mode:'local',local_google_enabled:true,url:base+'/_provider',publishable_key:'sb_publishable_fixture',google_enabled:true}}}));
 await page.route('**/api/v1/session/google',async route=>{expect(route.request().headers()['authorization']).toContain('Bearer ');local=true;exchanges++;await route.fulfill({json:{data:{csrf_token:'local-csrf'}}})});
 await page.route('**/api/v1/session',route=>local?route.fulfill({json:{data:{id:actor,identifier:'reviewer@shield.demo',display_name:'Local reviewer',csrf_token:'local-csrf',memberships:[{site_id:site,site_name:'Sensor corridor',role:'reviewer',features:{priority_rules:true,observation_map:true}}]}}}):route.fulfill({status:401,json:{detail:'Sign in'}}));
 await page.route('**/api/v1/sites/*/telemetry/live',route=>route.fulfill({json:{data:{sensors:[],baseline:{available:false}}}}));
 await page.goto('/login');
 await page.getByRole('combobox',{name:'Sign in as'}).selectOption('reviewer');
 const google=page.getByRole('button',{name:'Sign in with Google',exact:true});await expect(google).toBeEnabled();
 await expect(page.getByRole('link',{name:'Sign in with Google',exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Identifier',{exact:true})).toBeVisible();
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await google.click();await expect(page).toHaveURL(/\/_provider\/auth\/v1\/authorize/);
 expect(new URL(page.url()).searchParams.get('redirect_to')).toBe(base+'/auth/callback');
 await page.goto('/auth/callback?code=fixture-local-google-code');
 await expect(page.getByRole('heading',{name:'Verify your authenticator',exact:true})).toBeVisible();expect(exchanges).toBe(0);
 await page.getByLabel('Authenticator code',{exact:true}).fill('000000');await page.getByRole('button',{name:'Verify and open workspace',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('could not be verified');expect(exchanges).toBe(0);
 await page.getByLabel('Authenticator code',{exact:true}).fill('123456');await page.getByRole('button',{name:'Verify and open workspace',exact:true}).click();
 await expect(page).toHaveURL('/console/review');
 expect(exchanges).toBe(1);expect(calls.some(c=>c.url.includes('grant_type=pkce'))).toBe(true);
 await expect(page.getByRole('heading',{name:'Live Corridor Sensors'})).toBeVisible();
});

test('Google callback survives one interrupted application session read without exchanging its code again',async({page})=>{
 const calls=await stubProvider(page);let reads=0;
 await page.route('**/api/v1/session',route=>{
  if(!route.request().headers()['authorization']?.startsWith('Bearer '))return route.fulfill({status:401,json:{detail:'Sign in to send.'}});
  if(++reads===1)return route.abort('connectionreset');
  return route.fulfill({json:{data:{id:actor,identifier:'invited@example.test',display_name:'Fixture reporter',csrf_token:'fixture-csrf',memberships:[{site_id:site,site_name:'Fixture site',role:'reporter'}]}}});
 });
 await page.goto('/login');await page.getByRole('button',{name:'Sign in with Google'}).click();
 await expect(page).toHaveURL(/\/_provider\/auth\/v1\/authorize/);
 await page.goto('/auth/callback?code=fixture-recoverable-code');
 await expect(page).toHaveURL('/dashboard');
 expect(reads).toBe(2);
 expect(calls.filter(call=>call.url.includes('grant_type=pkce'))).toHaveLength(1);
});

test('Failed personal account provisioning keeps the verified user on sign-in',async({page})=>{
 await page.route('**/api/v1/session/register',route=>route.fulfill({status:503,json:{detail:'Personal dashboard could not be created. Retry.'}}));
 await stubProvider(page,{assigned:false});await page.goto('/login');await requestCode(page);await enterCode(page);
 await expect(page.getByRole('alert')).toContainText('Personal dashboard could not be created');await expect(page).toHaveURL('/login');
});

test('Email codes are requested only for existing accounts and resend respects cooldown',async({page})=>{
 await page.clock.install();const calls=await stubProvider(page);await page.goto('/login');await requestCode(page);
 await expect(page.getByRole('status').filter({hasText:'If this email has an account'})).toBeVisible();
 const request=calls.find(call=>call.url.includes('/otp'));expect(request?.body.create_user).toBe(false);expect(request?.body.email).toBe('invited@example.test');
 await expect(page.getByRole('button',{name:/Resend code in/})).toBeDisabled();
 await page.clock.fastForward(61000);await page.getByRole('button',{name:'Resend code',exact:true}).click();
 await expect.poll(()=>calls.filter(call=>call.url.includes('/otp')).length).toBe(2);
});

test('Wrong or expired OTP cannot open a workspace and can be corrected',async({page})=>{
 await stubProvider(page);await page.goto('/login');await requestCode(page);await enterCode(page,'00000000');
 await expect(page.getByRole('alert')).toContainText('invalid or expired');await expect(page).toHaveURL('/login');
 await enterCode(page);await expect(page).toHaveURL('/dashboard');
});

test('Changing email clears the prior code and verifies the new requested address',async({page})=>{
 await page.clock.install();const calls=await stubProvider(page);await page.goto('/login');await requestCode(page);
 await page.getByLabel('Verification code',{exact:true}).fill('87654321');await page.getByRole('button',{name:'Change email'}).click();
 await expect(page.getByLabel('Verification code',{exact:true})).toHaveCount(0);
 await page.getByLabel('Email address',{exact:true}).fill('another@example.test');await page.clock.fastForward(61000);
 await page.getByRole('button',{name:'Send sign-in code',exact:true}).click();await enterCode(page);
 await expect.poll(()=>calls.find(call=>call.url.includes('/verify'))?.body.email).toBe('another@example.test');await expect(page).toHaveURL('/dashboard');
});

test('Unknown invited address does not reveal account existence',async({page})=>{
 await stubProvider(page);await page.route('**/_provider/auth/v1/otp',route=>route.fulfill({status:400,json:{code:'signup_disabled',msg:'Signups not allowed'}}));
 await page.goto('/login');await requestCode(page);await expect(page.getByRole('status').filter({hasText:'If this email has an account'})).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Stalled authentication settings time out and a later settings request recovers',async({page})=>{
 await page.clock.install();let attempts=0;
 await page.route('**/api/v1/auth/config',route=>{attempts++;if(attempts===1)return;return route.fulfill({json:{data:{mode:'local'}}})});
 await page.goto('/login');await expect(page.getByText('Opening SHIELD…')).toBeVisible();
 await page.clock.fastForward(11000);
 await expect(page.getByRole('heading',{name:'Sign in to SHIELD'})).toBeVisible();
 await expect(page.getByLabel('Identifier',{exact:true})).toBeVisible();expect(attempts).toBeGreaterThanOrEqual(2);
});


test('OTP request timeout restores controls so the user can recover',async({page})=>{
 await page.clock.install();await stubProvider(page);await page.route('**/_provider/auth/v1/otp',()=>{});
 await page.goto('/login');await page.getByLabel('Email address',{exact:true}).fill('invited@example.test');
 await page.getByRole('button',{name:'Send sign-in code',exact:true}).click();await expect(page.getByRole('button',{name:'Sending code…'})).toBeDisabled();
 await page.clock.fastForward(31000);await expect(page.getByRole('alert')).toContainText('Could not request a code');
 await expect(page.getByRole('button',{name:'Send sign-in code',exact:true})).toBeEnabled();
});

test('Google and OTP sign-in reflow on a narrow phone and preserve keyboard access',async({page})=>{
 await stubProvider(page);await page.setViewportSize({width:360,height:800});await page.goto('/login');
 const google=page.getByRole('button',{name:'Sign in with Google'});await expect(google.locator('svg')).toBeVisible();
 await google.focus();await expect(google).toBeFocused();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:path.resolve(import.meta.dirname,'../../.runtime/google-otp-sign-in-mobile.png'),fullPage:true});
 await requestCode(page);await expect(page.getByLabel('Verification code',{exact:true})).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:path.resolve(import.meta.dirname,'../../.runtime/google-otp-code-mobile.png'),fullPage:true});
});


test('Failed sign-in settings offer a working retry without reloading',async({page})=>{
 await stubProvider(page);let attempts=0;
 await page.route('**/api/v1/auth/config',route=>{attempts++;return attempts<=2?route.fulfill({status:503,json:{detail:'Unavailable'}}):route.fulfill({json:{data:{mode:'supabase',url:base+'/_provider',publishable_key:'sb_publishable_fixture',google_enabled:true,email_enabled:true}}})});
 await page.goto('/login');await page.getByRole('button',{name:'Retry sign-in options'}).click();
 await expect(page.getByRole('button',{name:'Sign in with Google'})).toBeEnabled();await expect(page.getByRole('alert')).toHaveCount(0);
});


test('Email delivery pending keeps code requests disabled instead of sending a magic link',async({page})=>{
 const calls=await stubProvider(page);
 await page.route('**/api/v1/auth/config',route=>route.fulfill({json:{data:{mode:'supabase',url:base+'/_provider',publishable_key:'sb_publishable_fixture',google_enabled:true,email_enabled:true,email_otp_enabled:false}}}));
 await page.goto('/login');await expect(page.getByRole('button',{name:'Sign in with Google'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Send sign-in code'})).toBeDisabled();await expect(page.getByText('Email codes are not available yet. Contact your coordinator.')).toBeVisible();
 expect(calls.filter(call=>call.url.includes('/otp'))).toHaveLength(0);
});

test('Eight-digit OTP with leading zero submits unchanged string',async({page})=>{
 await stubProvider(page);
 let verifiedToken='';
 await page.route('**/_provider/auth/v1/verify',async route=>{
  const body=route.request().postDataJSON();
  verifiedToken=String(body?.token||'');
  if(verifiedToken!=='01234567')return route.fulfill({status:403,json:{msg:'mismatch'}});
  return route.fulfill({json:{access_token:accessToken(),refresh_token:'r',expires_in:3600,token_type:'bearer',user:{id:authUser,aud:'authenticated',email:'invited@example.test',email_confirmed_at:new Date().toISOString()}}});
 });
 await page.route('**/api/v1/session',route=>{
  const auth=route.request().headers()['authorization'];
  if(!auth?.startsWith('Bearer '))return route.fulfill({status:401,json:{detail:'Sign in to send.'}});
  return route.fulfill({json:{data:{id:actor,identifier:'invited@example.test',display_name:'Fixture reporter',csrf_token:'fixture-csrf',memberships:[{site_id:site,site_name:'Fixture site',role:'reporter'}]}}});
 });
 await page.goto('/login');await requestCode(page);await enterCode(page,'01234567');
 await expect(page).toHaveURL('/dashboard');
 expect(verifiedToken).toBe('01234567');
});

test('Leaving auth callback before code exchange finishes clears dangling provider session',async({page})=>{
 await stubProvider(page);
 let release!:()=>void;const gate=new Promise<void>(r=>release=r);let tokenHit=false;
 await page.route('**/_provider/auth/v1/token*',async route=>{
  tokenHit=true;await gate;
  return route.fulfill({json:{access_token:accessToken(),refresh_token:'r',expires_in:3600,token_type:'bearer',user:{id:authUser,aud:'authenticated',email:'invited@example.test',email_confirmed_at:new Date().toISOString()}}});
 });
 await page.goto('/login');
 await page.getByRole('button',{name:'Sign in with Google'}).click();
 await expect(page).toHaveURL(/\/_provider\/auth\/v1\/authorize/);
 await page.goto('/auth/callback?code=slow-code');
 await expect.poll(()=>tokenHit).toBe(true);
 await page.getByRole('link',{name:'Privacy'}).click();
 await expect(page).toHaveURL('/privacy');
 release();
 await expect.poll(async()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('auth-token')).map(k=>localStorage.getItem(k)))).toEqual([]);
});

test('Sign out recovers cleanly to login when server session already expired with 401',async({page})=>{
 await stubProvider(page);await page.goto('/login');await requestCode(page);await enterCode(page);
 await expect(page).toHaveURL('/dashboard');
 await page.route('**/api/v1/session/logout',route=>route.fulfill({status:401,json:{detail:'Expired'}}));
 await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await expect(page).toHaveURL('/login');
});

test('Verified pending recipient explicitly accepts an invitation before role routing',async({page})=>{
 await stubProvider(page,{assigned:false});let accepted=false;
 await page.route('**/api/v1/invitations/preview',route=>route.fulfill({json:{data:{email:'invited@example.test',role:'contractor',site_name:'Invited fixture site',status:'sent',invitation_reference:'fixture-preview-reference',csrf_token:'invitation-csrf'}}}));
 await page.route('**/api/v1/invitations/accept',route=>{expect(route.request().headers()['x-csrf-token']).toBe('invitation-csrf');expect(route.request().postDataJSON()).toEqual({invitation_reference:'fixture-preview-reference'});accepted=true;return route.fulfill({json:{data:{accepted:true}}})});
 await page.route('**/api/v1/session',route=>accepted?route.fulfill({json:{data:{id:actor,identifier:'invited@example.test',display_name:'Invited contractor',csrf_token:'fixture-csrf',memberships:[{site_id:site,site_name:'Invited fixture site',role:'contractor'}]}}}):route.fulfill({status:403,json:{detail:'Access not configured.'}}));
 await page.route('**/api/v1/tasks?**',route=>route.fulfill({json:{data:[]}}));
 await page.goto('/login');await requestCode(page);await page.getByLabel('Verification code',{exact:true}).fill('12345678');await page.getByRole('button',{name:'Verify and sign in'}).click();
 await expect(page.getByRole('heading',{name:'Accept site invitation',exact:true})).toBeVisible();expect(accepted).toBe(false);await expect(page.getByText('invited@example.test',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Accept invitation and continue'}).click();await expect(page).toHaveURL('/dashboard');expect(accepted).toBe(true);await expect(page.getByRole('link',{name:'Report',exact:true})).toHaveCount(0);
});

async function mfaFixture(page:Page){
 await stubProvider(page);
 const factorId='e5555555-5555-4555-8555-555555555555';
 const state={factor:true,verifications:0,removals:0,sessionFails:false,refreshFails:false,factorReadsFail:false};
 const user=()=>({id:authUser,aud:'authenticated',email:'invited@example.test',email_confirmed_at:new Date().toISOString(),factors:state.factor?[{id:factorId,status:'verified',factor_type:'totp',friendly_name:'Fixture authenticator'}]:[]});
 await page.route('**/_provider/auth/v1/user',route=>state.factorReadsFail?route.fulfill({status:500,json:{msg:'Fixture factor read unavailable'}}):route.fulfill({json:user()}));
 await page.route('**/_provider/auth/v1/factors/**',route=>{
  if(route.request().method()==='DELETE'){state.factor=false;state.removals++;return route.fulfill({json:{id:factorId}})}
  if(route.request().url().endsWith('/challenge'))return route.fulfill({json:{id:'fixture-challenge',expires_at:Math.floor(Date.now()/1000)+300}});
  state.verifications++;
  return route.fulfill({json:{access_token:accessToken('aal2'),refresh_token:'fixture-refresh-token',expires_in:3600,token_type:'bearer',user:user()}});
 });
 await page.route('**/_provider/auth/v1/token?grant_type=refresh_token',route=>state.refreshFails?route.fulfill({status:503,json:{msg:'Fixture refresh unavailable'}}):route.fulfill({json:{access_token:accessToken('aal1'),refresh_token:'fixture-refreshed-token',expires_in:3600,token_type:'bearer',user:user()}}));
 await page.route('**/api/v1/session',route=>!route.request().headers()['authorization']?.startsWith('Bearer ')?route.fulfill({status:401,json:{detail:'Sign in'}}):state.sessionFails?route.fulfill({status:503,json:{detail:'Fixture application session unavailable'}}):route.fulfill({json:{data:{id:actor,identifier:'invited@example.test',display_name:'Fixture reporter',csrf_token:'fixture-csrf',memberships:[{site_id:site,site_name:'Fixture site',role:'reporter'}]}}}));
 await page.goto('/login');await requestCode(page);await enterCode(page);await expect(page).toHaveURL('/dashboard');
 await page.getByRole('link',{name:'Account security',exact:true}).click();
 await expect(page.getByLabel('Authenticator code',{exact:true})).toBeVisible();
 return state;
}

test('Committed MFA verification retries session sync without verifying twice',async({page})=>{
 const state=await mfaFixture(page);state.sessionFails=true;
 await page.getByLabel('Authenticator code',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Verify authenticator',exact:true}).click();
 await expect(page.getByRole('button',{name:'Retry session update',exact:true})).toBeVisible();
 expect(state.verifications).toBe(1);
 state.sessionFails=false;
 await page.getByRole('button',{name:'Retry session update',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Authenticator verified');
 expect(state.verifications).toBe(1);
});

test('Factor loading failure never offers premature authenticator setup',async({page})=>{
 const state=await mfaFixture(page);state.factorReadsFail=true;
 await page.getByRole('button',{name:'Retry account details',exact:true}).click();
 await expect(page.getByRole('alert')).toBeVisible();
 await expect(page.getByRole('button',{name:'Set up authenticator',exact:true})).toHaveCount(0);
 state.factorReadsFail=false;
 await page.getByRole('button',{name:'Retry account details',exact:true}).click();
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Remove verified authenticator',exact:true})).toBeDisabled();
});

test('Removed MFA factor retains a refresh-only retry after provider outage',async({page})=>{
 const state=await mfaFixture(page);
 await page.getByLabel('Authenticator code',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Verify authenticator',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Authenticator verified');
 state.refreshFails=true;
 await page.getByRole('button',{name:'Remove verified authenticator',exact:true}).click();
 await expect(page.getByRole('button',{name:'Retry session update',exact:true})).toBeVisible();
 expect(state.removals).toBe(1);
 await expect(page.getByRole('button',{name:'Retry session update',exact:true})).toBeEnabled({timeout:45000});
 await expect(page.getByRole('button',{name:'Set up authenticator',exact:true})).toHaveCount(0);
 state.refreshFails=false;
 // The SDK keeps a short refresh-failure cooldown. Advance only browser time.
 await page.clock.install();await page.clock.fastForward(61000);
 await page.getByRole('button',{name:'Retry session update',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Authenticator removed');
 expect(state.removals).toBe(1);
});

for(const logoutStatus of [200,503])test(`MFA cache write racing ${logoutStatus} logout preserves the correct actor state`,async({page})=>{
 await mfaFixture(page);
 await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
  const windowState=window as any;windowState.__releaseActorWrite=false;windowState.__actorWriteStarted=false;
  const original=IDBObjectStore.prototype.put,originalGet=IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.put=function(value:any,...args:any[]){if(this.name==='meta'&&value?.key==='actor')windowState.__actorWriteStarted=true;return original.call(this,value,...args as [IDBValidKey])};
  // cacheUser first reads the actor epoch, so that blocked read already marks the cache write as in flight.
  IDBObjectStore.prototype.get=function(query:any){if(this.name==='meta'&&query==='actor-epoch')windowState.__actorWriteStarted=true;return originalGet.call(this,query)};
  const open=indexedDB.open('shield-field-v1');open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const database=open.result,transaction=database.transaction('meta','readwrite');transaction.oncomplete=()=>database.close();const hold=()=>{const request=transaction.objectStore('meta').get('actor');request.onsuccess=()=>{if(!windowState.__releaseActorWrite)hold()}};hold();resolve()};
 }));
 let logoutStarted=false;let releaseLogout!:()=>void;const gate=new Promise<void>(resolve=>releaseLogout=resolve);
 await page.route('**/api/v1/session/logout',async route=>{logoutStarted=true;await gate;return route.fulfill({status:logoutStatus,json:logoutStatus===200?{data:{signed_out:true}}:{detail:'Fixture logout failed'}})});
 await page.getByLabel('Authenticator code',{exact:true}).fill('123456');await page.getByRole('button',{name:'Verify authenticator',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>(window as any).__actorWriteStarted)).toBe(true);
 // Sign-out first records its barrier in the held meta store, so the logout request can only
 // start once the blocked cache write is released; the request itself stays gated below.
 await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await page.evaluate(()=>{(window as any).__releaseActorWrite=true});
 await expect.poll(()=>logoutStarted).toBe(true);
 await expect(page.getByRole('status').filter({hasText:'Authenticator verified'})).toBeVisible();
 releaseLogout();
 if(logoutStatus===200)await expect(page).toHaveURL('/login');else await expect(page.getByRole('alert').filter({hasText:'Fixture logout failed'})).toBeVisible();
 const cached=await page.evaluate(()=>new Promise<any>((resolve,reject)=>{const open=indexedDB.open('shield-field-v1');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const database=open.result,transaction=database.transaction('meta','readonly'),request=transaction.objectStore('meta').get('actor');request.onsuccess=()=>resolve(request.result);transaction.oncomplete=()=>database.close()}}));
 if(logoutStatus===200)expect(cached).toBeUndefined();else expect(cached?.value.id).toBe(actor);
});

test('Managed tokens use tab storage and remove only the legacy project credentials',async({page})=>{
 await page.addInitScript(()=>{
  localStorage.setItem('sb-127-auth-token','legacy-credential');
  localStorage.setItem('sb-127-auth-token-code-verifier','legacy-verifier');
  localStorage.setItem('unrelated-preference','keep');
 });
 await stubProvider(page);await page.goto('/login');await requestCode(page);await enterCode(page);
 await expect(page).toHaveURL('/dashboard');
 const storage=await page.evaluate(()=>({persistent:localStorage.getItem('sb-127-auth-token'),verifier:localStorage.getItem('sb-127-auth-token-code-verifier'),preference:localStorage.getItem('unrelated-preference'),tab:sessionStorage.getItem('sb-127-auth-token')}));
 expect(storage.persistent).toBeNull();expect(storage.verifier).toBeNull();expect(storage.preference).toBe('keep');
 expect(JSON.parse(storage.tab||'{}').refresh_token).toBe('fixture-refresh-token');
});

async function fillPublicSignup(page:Page){
 await page.getByLabel('Full name',{exact:true}).fill('Public hosted user');
 await page.getByLabel('Email address',{exact:true}).fill('public@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Public-password-2026!');
 await page.getByLabel('Confirm password',{exact:true}).fill('Public-password-2026!');
}

test('public signup hosted account confirms email before entering a dashboard',async({page})=>{
 await stubProvider(page);
 let signupBody:any;
 await page.route('**/_provider/auth/v1/signup*',route=>{
  signupBody=route.request().postDataJSON();
  return route.fulfill({json:{id:authUser,aud:'authenticated',email:'public@example.test',user_metadata:{display_name:'Public hosted user'},identities:[{id:'email'}],created_at:new Date().toISOString()}});
 });
 await page.goto('/signup');await fillPublicSignup(page);
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Check your email to confirm'})).toBeVisible();
 await expect(page).toHaveURL('/signup');
 expect(signupBody.email).toBe('public@example.test');
 expect(signupBody.data).toEqual({display_name:'Public hosted user'});
 await expect(page.getByRole('button',{name:'Create account',exact:true})).toBeDisabled();
});

test('public signup hosted identity and later password login open its private dashboard',async({page})=>{
 await stubProvider(page);
 let registered=false;
 const providerSession={access_token:accessToken(),refresh_token:'public-refresh',expires_in:3600,token_type:'bearer',user:{id:authUser,aud:'authenticated',email:'public@example.test',email_confirmed_at:new Date().toISOString(),user_metadata:{display_name:'Public hosted user'},created_at:new Date().toISOString()}};
 await page.route('**/_provider/auth/v1/signup*',route=>route.fulfill({json:providerSession}));
 await page.route('**/api/v1/session/register',route=>{
  expect(route.request().headers()['authorization']).toMatch(/^Bearer /);
  expect(route.request().postDataJSON()).toEqual({display_name:'Public hosted user'});
  registered=true;return route.fulfill({json:{data:{id:actor}}});
 });
 await page.route('**/api/v1/session',route=>{
  if(!route.request().headers()['authorization'])return route.fulfill({status:401,json:{detail:'Sign in'}});
  if(!registered)return route.fulfill({status:403,json:{detail:'Access not configured'}});
  return route.fulfill({json:{data:{id:actor,identifier:'public@example.test',display_name:'Public hosted user',csrf_token:'fixture-csrf',memberships:[]}}});
 });
 await page.route('**/api/v1/session/logout',route=>route.fulfill({json:{data:{signed_out:true}}}));
 await page.goto('/signup');await fillPublicSignup(page);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page).toHaveURL('/dashboard');
 await expect(page.getByRole('heading',{name:'Your dashboard',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Open my workspace',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/login');
 await page.getByRole('button',{name:'Use password',exact:true}).click();
 await page.getByLabel('Email address',{exact:true}).fill('public@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Public-password-2026!');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page).toHaveURL('/dashboard');
});

test('signup email confirms in a fresh tab without the original PKCE verifier',async({page,context})=>{
 await stubProvider(page);
 await page.route('**/_provider/auth/v1/signup*',route=>route.fulfill({json:{id:authUser,aud:'authenticated',email:'public@example.test',identities:[{id:'email'}],created_at:new Date().toISOString()}}));
 await page.goto('/signup');await fillPublicSignup(page);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Check your email to confirm'})).toBeVisible();
 const confirmation=await context.newPage();
 try {
  await stubProvider(confirmation,{assigned:false});
  let verified=false,registered=false;
  await confirmation.route('**/_provider/auth/v1/verify',route=>{
   expect(route.request().postDataJSON()).toMatchObject({token_hash:'fixture-signup-hash',type:'email'});
   verified=true;
   return route.fulfill({json:{access_token:accessToken(),refresh_token:'signup-refresh',expires_in:3600,token_type:'bearer',user:{id:authUser,aud:'authenticated',email:'public@example.test',email_confirmed_at:new Date().toISOString(),user_metadata:{display_name:'Public hosted user'},created_at:new Date().toISOString()}}});
  });
  await confirmation.route('**/api/v1/session',route=>{
   if(!verified||!route.request().headers()['authorization'])return route.fulfill({status:401,json:{detail:'Sign in'}});
   if(!registered)return route.fulfill({status:403,json:{detail:'Access not configured'}});
   return route.fulfill({json:{data:{id:actor,identifier:'public@example.test',display_name:'Public hosted user',csrf_token:'fixture-csrf',memberships:[]}}});
  });
  await confirmation.route('**/api/v1/session/register',route=>{registered=true;return route.fulfill({json:{data:{id:actor}}});});
  await confirmation.goto('/auth/callback?token_hash=fixture-signup-hash&type=email');
  await expect(confirmation).toHaveURL('/dashboard');
  await expect(confirmation.getByRole('heading',{name:'Your dashboard',exact:true})).toBeVisible();
  expect(verified&&registered).toBe(true);
  expect(await confirmation.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('auth-token')))).toEqual([]);
 } finally {await confirmation.close();}
});

test('expired signup email fails safely and removes the token from the address bar',async({page})=>{
 await stubProvider(page);
 await page.route('**/_provider/auth/v1/verify',route=>route.fulfill({status:403,json:{code:'otp_expired',msg:'Token has expired'}}));
 await page.goto('/auth/callback?token_hash=expired-signup-hash&type=email');
 await expect(page.getByRole('alert')).toContainText('expired');
 await expect(page).toHaveURL('/auth/callback');
 await expect(page.getByRole('link',{name:'Return to sign in',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('auth-token')))).toEqual([]);
});
