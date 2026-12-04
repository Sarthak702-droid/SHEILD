import type {SupabaseClient} from '@supabase/supabase-js';
export type AuthConfig = {mode:'local'|'supabase';url?:string;publishable_key?:string;google_enabled?:boolean;email_enabled?:boolean};
let configRequest:Promise<AuthConfig>|undefined;
let clientRequest:Promise<SupabaseClient|null>|undefined;

export function authConfig():Promise<AuthConfig> {
  if(!configRequest) configRequest=fetch('/api/v1/auth/config',{credentials:'same-origin',cache:'no-store'})
    .then(async response=>{if(!response.ok)throw new Error('Could not load sign-in settings. Reconnect and retry.');return (await response.json()).data as AuthConfig})
    .catch(error=>{configRequest=undefined;throw error});
  return configRequest;
}
export async function authClient():Promise<SupabaseClient|null> {
  if(!clientRequest) clientRequest=(async()=>{
    const config=await authConfig();
    if(config.mode==='local')return null;
    if(!config.url||!config.publishable_key?.startsWith('sb_publishable_'))throw new Error('Supabase sign-in is not configured.');
    const {createClient}=await import('@supabase/supabase-js');
    return createClient(config.url,config.publishable_key,{auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
  })().catch(error=>{clientRequest=undefined;throw error});
  return clientRequest;
}
export async function authorization():Promise<string|undefined> {
  const client=await authClient();
  if(!client)return undefined;
  const {data,error}=await client.auth.getSession();
  if(error)throw new Error('Sign-in could not be refreshed. Your saved work is retained.');
  return data.session?'Bearer '+data.session.access_token:undefined;
}
export async function clearProviderSession() {
  const client=await authClient();
  if(client){const {error}=await client.auth.signOut({scope:'local'});if(error)throw new Error('Could not clear provider sign-in. Retry while connected.');}
}
