import {authorization,clearProviderSession} from './auth';
export type Membership={site_id:string;role:string;site_name:string};
export type User={id:string;identifier:string;display_name:string;memberships:Membership[];csrf_token?:string;offline_until?:number};
export class ApiError extends Error{constructor(public status:number,message:string){super(message)}}
let csrf='';
export function setCsrf(s:string){csrf=s}
export async function api<T=any>(path:string,options:RequestInit={},key?:string):Promise<T>{
 const headers=new Headers(options.headers);if(options.body&&!(options.body instanceof Blob))headers.set('Content-Type','application/json');
 if(options.method&&options.method!=='GET'){headers.set('X-CSRF-Token',csrf);if(key)headers.set('Idempotency-Key',key)}
 const controller=new AbortController();const abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)controller.abort();
 const timer=setTimeout(abort,30000);
 try{
  const bearer=await authorization();if(bearer)headers.set('Authorization',bearer);
  const res=await fetch(path.startsWith('/api/')?path:'/api/v1'+path,{...options,signal:controller.signal,headers,credentials:'same-origin'});
  const data=await res.json().catch(()=>{throw new ApiError(res.ok?0:res.status,'Could not read the server response. Local records are retained; retry with the same ID.')});
  if(!res.ok)throw new ApiError(res.status,data.detail||'Request could not be completed.');return data;
 }catch(e){if(e instanceof ApiError)throw e;throw new ApiError(0,'No server connection. Local records are retained.')}
 finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort)}
}
export const post=async(path:string,body:unknown,key:string=crypto.randomUUID())=>{const result=await api(path,{method:'POST',body:JSON.stringify(body)},key);if(path==='/session/logout')await clearProviderSession();return result};
export async function getSession():Promise<User>{const r=await api('/session');setCsrf(r.data.csrf_token);return r.data}
