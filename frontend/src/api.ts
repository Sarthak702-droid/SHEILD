export type Membership={site_id:string;role:string;site_name:string};
export type User={id:string;identifier:string;display_name:string;memberships:Membership[];csrf_token?:string;offline_until?:number};
export class ApiError extends Error{constructor(public status:number,message:string){super(message)}}
let csrf='';
export function setCsrf(s:string){csrf=s}
export async function api<T=any>(path:string,options:RequestInit={},key?:string):Promise<T>{
 const headers=new Headers(options.headers);if(options.body&&!(options.body instanceof Blob))headers.set('Content-Type','application/json');
 if(options.method&&options.method!=='GET'){headers.set('X-CSRF-Token',csrf);if(key)headers.set('Idempotency-Key',key)}
 let res:Response;try{res=await fetch(path.startsWith('/api/')?path:'/api/v1'+path,{...options,headers,credentials:'same-origin'})}catch{throw new ApiError(0,'No server connection. Local records are retained.')} 
 const data=await res.json().catch(()=>({detail:'Could not read the server response.'}));
 if(!res.ok)throw new ApiError(res.status,data.detail||'Request could not be completed.');return data;
}
export const post=(path:string,body:unknown,key:string=crypto.randomUUID())=>api(path,{method:'POST',body:JSON.stringify(body)},key);
export async function getSession():Promise<User>{const r=await api('/session');setCsrf(r.data.csrf_token);return r.data}
