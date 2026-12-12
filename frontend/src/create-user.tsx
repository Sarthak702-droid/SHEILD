import {useEffect, useRef, useState, type FormEvent} from 'react';
import {authConfig} from './auth';
import {post, type User} from './api';
import {roleLabels} from './permissions';
import {InvitationPanel} from './admin-p1';

export function CreateUser({site,user,onCreated}:{site:string;user:User;onCreated:()=>void}) {
  const [mode,setMode]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const operation=useRef<{body:string;key:string}|null>(null);
  useEffect(()=>{let active=true;authConfig().then(c=>{if(active)setMode(c.mode);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  async function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;
    const form=event.currentTarget,fields=new FormData(form);
    const body={site_id:site,email:String(fields.get('email')).trim(),display_name:String(fields.get('name')).trim(),password:String(fields.get('password')),role:String(fields.get('role')),reason:String(fields.get('reason')).trim()};
    const serialized=JSON.stringify(body);
    if(operation.current?.body!==serialized)operation.current={body:serialized,key:crypto.randomUUID()};
    setBusy(true);setError('');setMessage('');
    try{await post('/access/users',body,operation.current.key);operation.current=null;form.reset();setMessage('Account created with the selected site role. The user can sign in from the user or administrator login page.');onCreated();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  if(mode==='supabase')return <InvitationPanel site={site} user={user}/>;
  return <section className="panel"><h2>Create a user</h2>
    {error&&<p role="alert" className="notice error">{error}</p>}{message&&<p role="status">{message}</p>}
    {!mode?<p>Loading account creation options…</p>:<form className="access-form" onSubmit={create}><fieldset disabled={busy}>
      <label>New user name<input name="name" required maxLength={120}/></label>
      <label>New user email<input name="email" type="email" required maxLength={200}/></label>
      <label>New user password<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200}/></label>
      <label>New user role<select name="role">{Object.entries(roleLabels).map(([role,label])=><option key={role} value={role}>{label}</option>)}</select></label>
      <label>Account creation reason<textarea name="reason" required maxLength={2000}/></label>
      <button className="button" disabled={!navigator.onLine}>{busy?'Creating account…':'Create user'}</button>
    </fieldset></form>}
  </section>;
}
