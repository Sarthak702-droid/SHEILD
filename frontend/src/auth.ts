import type {SupabaseClient} from '@supabase/supabase-js';
import {apiCredentials,apiOrigin,apiUrl,nativeApp} from './platform';
export type AuthConfig = {mode:'local'|'supabase';local_google_enabled?:boolean;url?:string;publishable_key?:string;google_enabled?:boolean;email_enabled?:boolean;email_otp_enabled?:boolean};
let configRequest:Promise<AuthConfig>|undefined;
let clientRequest:Promise<SupabaseClient|null>|undefined;

export function authConfig():Promise<AuthConfig> {
  if(!configRequest){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),10000);
    configRequest=fetch(apiUrl('/api/v1/auth/config'),{credentials:apiCredentials,cache:'no-store',signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw new Error('Could not load sign-in settings. Reconnect and retry.');
        const config=(await response.json()).data as AuthConfig;
        // Local demo sign-in is a same-origin cookie; the app only ever sends a bearer token.
        if(apiOrigin&&config.mode!=='supabase')throw new Error('This SHIELD server uses local demo sign-in, which the Android app does not support.');
        return config;
      })
      // A refused or unreachable server surfaces as a bare TypeError; say what happened instead.
      .catch(error=>{configRequest=undefined;throw error instanceof TypeError||error?.name==='AbortError'?new Error('Could not reach the SHIELD server. Check the connection and retry.'):error})
      .finally(()=>clearTimeout(timer));
  }
  return configRequest;
}
/** Bound provider/configuration work as well as the final application request. */
export function untilAborted<T>(work:()=>Promise<T>,signal:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);reject(new DOMException('Request cancelled','AbortError'))};
    if(signal.aborted){abort();return;}
    signal.addEventListener('abort',abort,{once:true});
    work().then(value=>{signal.removeEventListener('abort',abort);resolve(value)},error=>{signal.removeEventListener('abort',abort);reject(error)});
  });
}
/** Bound provider requests while preserving SDK cancellation and session locking. */
async function providerFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const controller=new AbortController();
 const caller=init?.signal||(input instanceof Request?input.signal:undefined);
 const abort=()=>controller.abort(caller?.reason);
 if(caller?.aborted)abort();else caller?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(),30000);
 try{return await fetch(input,{...init,signal:controller.signal})}
 finally{clearTimeout(timer);caller?.removeEventListener('abort',abort)}
}
export async function authClient():Promise<SupabaseClient|null> {
  if(!clientRequest) clientRequest=(async()=>{
    const config=await authConfig();
    if(config.mode==='local'&&!config.local_google_enabled)return null;
    if(!config.url||!config.publishable_key?.startsWith('sb_publishable_'))throw new Error('Supabase sign-in is not configured.');
    const {createClient}=await import('@supabase/supabase-js');
    const storageKey='sb-'+new URL(config.url).hostname.split('.')[0]+'-auth-token';
    // Retire only this project's old persistent credentials. PKCE and refreshed
    // sessions now survive same-tab navigation/reload, not browser restarts.
    // The Android app keeps its session in app-private storage instead: Android may end the
    // process at any time, and a field device must not need connectivity to sign in again.
    if(!nativeApp)for(const suffix of ['', '-code-verifier', '-user'])localStorage.removeItem(storageKey+suffix);
    return createClient(config.url,config.publishable_key,{global:{fetch:providerFetch},auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true,storage:nativeApp?localStorage:sessionStorage,storageKey}});
  })().catch(error=>{clientRequest=undefined;throw error});
  return clientRequest;
}
export async function authorization():Promise<string|undefined> {
  // Local federation exchanges identity once for an HttpOnly session, not bearer API access.
  if((await authConfig()).mode==='local')return undefined;
  const client=await authClient();
  if(!client)return undefined;
  const {data,error}=await client.auth.getSession();
  if(error)throw new Error('Sign-in could not be refreshed. Your saved work is retained.');
  return data.session?'Bearer '+data.session.access_token:undefined;
}
export async function exchangeLocalGoogleSession():Promise<void>{
  const client=await authClient();
  const token=client?(await client.auth.getSession()).data.session?.access_token:undefined;
  if(!token)throw new Error('Google sign-in expired. Start sign-in again.');
  const response=await fetch(apiUrl('/api/v1/session/google'),{method:'POST',credentials:apiCredentials,
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  const result=await response.json();
  if(!response.ok)throw new Error(result.detail||'Google sign-in could not open the local workspace.');
}
export async function clearProviderSession() {
  const client=await authClient();
  if(client){const {error}=await client.auth.signOut({scope:'local'});if(error)throw new Error('Could not clear provider sign-in. Retry while connected.');}
}
