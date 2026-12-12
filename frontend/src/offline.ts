import Dexie,{type Table} from 'dexie';
import {api,post,getSession,ApiError,type User} from './api';
import {t} from './i18n';
import {can, sitesFor, mayRecordTask} from './permissions';
import {nativeApp} from './platform';
export type LocalFile={id:string;blob:Blob;name:string;mime:string;state?:string;media_id?:string;error?:string};
export type Draft={id:string;owner:string;site_id:string;category:string;config_revision?:number;category_options?:{code:string;label:string}[];observed_at:string;landmark_text:string;description:string;location?:{longitude:number;latitude:number;accuracy_m:number;source:string};files:LocalFile[];state:string;created_at:string;refreshed_at?:string;receipt?:any;server?:any};
export type Op={id:string;owner:string;kind:'report'|'result';aggregate:string;payload:any;files:LocalFile[];state:string;attempts:number;server_failures?:number;next_at:number;created_at:string;error?:string;last_status?:number;report_id?:string;task_id?:string;result?:any;closure?:any;closure_id?:string};
class FieldDB extends Dexie{
 meta!:Table<{key:string;value:any},string>;drafts!:Table<Draft,string>;outbox!:Table<Op,string>;tasks!:Table<{id:string;owner:string;data:any;refreshed_at:string},string>;
 constructor(){super('shield-field-v1');this.version(1).stores({meta:'key',drafts:'id,owner,state',outbox:'id,owner,aggregate,state',tasks:'id,owner'})}
}
export const db=new FieldDB();
export const readMeta=async(key:string)=>(await db.meta.get(key))?.value;
const ACTOR_WORK_PREFIXES=['working:','taskwork:'];
// Sign-out freezes local work writes before counting unsent drafts, so nothing saved while
// logout is pending can be deleted without having been offered in the confirmation. The
// barrier lives in IndexedDB so other open tabs honour it too; a stale one (crashed tab)
// expires on its own.
const SIGN_OUT_BARRIER='signout-barrier';
const SIGN_OUT_BARRIER_MS=120000;
// Each sign-out attempt (in any tab) holds its own token; writes stay frozen while any holds.
const barrierHolders=async():Promise<Record<string,number>>=>({...((await db.meta.get(SIGN_OUT_BARRIER))?.value?.holders||{})});
/** Raises the barrier for one sign-out attempt and returns its token. */
export async function freezeActorWrites():Promise<string>{
 const token=crypto.randomUUID();
 await db.transaction('rw',db.meta,async()=>{
  const holders=await barrierHolders();holders[token]=Date.now();
  await db.meta.put({key:SIGN_OUT_BARRIER,value:{holders}});
 });
 return token;
}
// Every committed piece of actor work bumps this counter, so sign-out can tell that anything
// (a new draft, an edited one, an added photo) changed since it showed its confirmation.
const WORK_GEN='work-gen';
export async function readWorkGeneration():Promise<number>{return (await db.meta.get(WORK_GEN))?.value??0}
export class ActorWorkChanged extends Error{}
/**
 * Re-stamps this attempt's hold so a long-open confirmation keeps writes frozen. Throws
 * ActorWorkChanged if any actor work was committed since expectedGen (for example while the
 * hold had lapsed), so the caller never discards work the user did not confirm.
 */
export async function renewActorWrites(token:string,expectedGen:number){
 await db.transaction('rw',db.meta,async()=>{
  if(await readWorkGeneration()!==expectedGen)throw new ActorWorkChanged('Draft work changed on this device while signing out. Review it, then sign out again.');
  const holders=await barrierHolders();
  holders[token]=Date.now();
  await db.meta.put({key:SIGN_OUT_BARRIER,value:{holders}});
 });
}
/** Releases only this attempt's hold; another attempt's freeze stays in force. */
export async function releaseActorWrites(token:string){
 await db.transaction('rw',db.meta,async()=>{
  const holders=await barrierHolders();delete holders[token];
  if(Object.keys(holders).length)await db.meta.put({key:SIGN_OUT_BARRIER,value:{holders}});
  else await db.meta.delete(SIGN_OUT_BARRIER);
 });
}
/**
 * Call inside a transaction that includes db.meta, right before committing local work. With
 * owner, also refuses work for anyone but the cached actor (a late autosave after sign-out).
 */
async function assertActorWritable(owner?:string){
 const now=Date.now();
 if(Object.values(await barrierHolders()).some(at=>now-at<SIGN_OUT_BARRIER_MS))throw new Error(t('error.signingOut'));
 if(owner&&(await db.meta.get('actor'))?.value?.id!==owner)throw new Error(t('error.signedOutChange'));
 await db.meta.put({key:WORK_GEN,value:(await readWorkGeneration())+1});
}
export const putMeta=async(key:string,value:any)=>{
 const prefix=ACTOR_WORK_PREFIXES.find(p=>key.startsWith(p));
 if(!prefix){await db.meta.put({key,value});return;}
 // Keys are 'working:<owner>' and 'taskwork:<owner>:<task>'; a late save from a tab whose
 // actor was signed out elsewhere must not recreate cleared work.
 const owner=key.slice(prefix.length).split(':')[0];
 await db.transaction('rw',db.meta,async()=>{await assertActorWritable(owner);await db.meta.put({key,value});});
};
/** A draft the user actually started: not the empty form the capture screen opens with. */
export const draftHasContent=(d:Draft)=>d.state==='draft'&&(Boolean(d.landmark_text?.trim())||Boolean(d.description?.trim())||Boolean(d.location)||(d.files?.length??0)>0);
/** Task work with user input; TaskDetail autosaves the default form as soon as it loads. */
export const taskWorkHasContent=(value:any)=>Boolean(value?.form?.note?.trim())||Boolean(value?.form?.exception?.trim())||(value?.files?.length??0)>0||Boolean(value?.visitLocation);
const ACTOR_META_PREFIXES=['config:','working:','last-sync:','retired-op:','taskwork:','sync-pause:','sync-cursor:'];
// Sign-out invalidates in-flight actor writes. The local counter stops this tab's prepare
// runs; the persisted ACTOR_EPOCH does the same for writes started in other tabs.
let actorStorageEpoch=0;
const ACTOR_EPOCH='actor-epoch';
let activePrepare:Promise<void>|null=null;
let prepareChain:Promise<void>=Promise.resolve();
export async function readActorEpoch():Promise<number>{return (await db.meta.get(ACTOR_EPOCH))?.value??0}
export async function bumpActorStorageEpoch(){
 ++actorStorageEpoch;
 await db.transaction('rw',db.meta,async()=>{await db.meta.put({key:ACTOR_EPOCH,value:(await readActorEpoch())+1})});
}
/** Waits for field preparation, but never longer than timeoutMs: cached data stays usable. */
export async function waitForPrepare(timeoutMs=8000){
 const deadline=Date.now()+timeoutMs;
 while(activePrepare){
  const remaining=deadline-Date.now();
  if(remaining<=0)return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  await Promise.race([activePrepare.catch(()=>{}),new Promise<void>(resolve=>{timer=setTimeout(resolve,remaining)})]);
  clearTimeout(timer);
 }
}
/**
 * Removes cached operational data that does not belong to keepOwnerId. Owners with queued
 * evidence keep their records. Without keepOwnerId (sign-out) the cached actor is always
 * removed, even when queued evidence defers the rest of the cleanup.
 * With requireActor, nothing is pruned unless keepOwnerId is still the cached actor.
 * Returns false when it skipped for that reason.
 */
export async function clearActorStorage(keepOwnerId?:string,requireActor=false,discardOwnerId?:string,expectedWorkGen?:number):Promise<boolean>{
 if(!keepOwnerId)await bumpActorStorageEpoch();
 return db.transaction('rw',db.drafts,db.tasks,db.meta,db.outbox,async()=>{
  const actor=await db.meta.get('actor');
  if(keepOwnerId&&requireActor&&actor?.value?.id!==keepOwnerId)return false;
  // Sign-out: discard only what the user confirmed. Any work committed since expectedWorkGen
  // (even after the hold lapsed) makes this refuse, in the same transaction as the deletes.
  if(expectedWorkGen!==undefined&&await readWorkGeneration()!==expectedWorkGen)return false;
  const outboxOps=await db.outbox.toArray();
  if(!keepOwnerId){
   const pending=new Set(outboxOps.map(op=>op.aggregate));
   await db.drafts.filter(d=>d.state==='received'&&!pending.has(d.id)).delete();
   await db.tasks.clear();
   await db.meta.filter(e=>['config:','sync-cursor:','last-sync:'].some(p=>e.key.startsWith(p))).delete();
  }
  const protectedOwners=new Set<string>(outboxOps.map(op=>op.owner));
  // Unsent drafts and task work survive an actor switch; only their own author's confirmed
  // sign-out (discardOwnerId) discards them. Queries stay owner-scoped, so nobody else sees them.
  for(const d of await db.drafts.filter(draftHasContent).toArray())if(d.owner!==discardOwnerId)protectedOwners.add(d.owner);
  for(const e of await db.meta.filter(e=>e.key.startsWith('taskwork:')&&taskWorkHasContent(e.value)).toArray()){
   const owner=e.key.split(':')[1];if(owner&&owner!==discardOwnerId)protectedOwners.add(owner);
  }
  if(keepOwnerId)protectedOwners.add(keepOwnerId);
  if(!protectedOwners.size){
   await db.drafts.clear();
   await db.tasks.clear();
   await db.meta.delete('actor');
   await db.meta.filter(entry=>ACTOR_META_PREFIXES.some(p=>entry.key.startsWith(p))).delete();
   return true;
  }
  await db.drafts.filter(d=>!protectedOwners.has(d.owner)).delete();
  await db.tasks.filter(t=>!protectedOwners.has(t.owner)).delete();
  // Replacing another cached actor needs no epoch bump: its runs see the actor change.
  if(actor?.value?.id&&(!keepOwnerId||actor.value.id!==keepOwnerId))await db.meta.delete('actor');
  await db.meta.filter(entry=>ACTOR_META_PREFIXES.some(p=>entry.key.startsWith(p))&&!protectedOwners.has(entry.key.split(':')[1]||'')).delete();
  return true;
 });
}
/**
 * Caches u as the device actor. Pass sinceEpoch (from readActorEpoch) when the session was
 * fetched earlier: if any tab signed out since, neither the cleanup nor the write happens.
 */
export async function cacheUser(u:User,sinceEpoch?:number):Promise<boolean>{
 const startEpoch=sinceEpoch??await readActorEpoch();
 const {csrf_token,...safe}=u;
 return db.transaction('rw',db.drafts,db.tasks,db.meta,db.outbox,async()=>{
  const epoch=await readActorEpoch();
  if(epoch!==startEpoch)return false;
  // Switching the device actor invalidates every in-flight write started for the previous one
  // (in this tab or another), exactly as a sign-out does.
  if((await db.meta.get('actor'))?.value?.id!==u.id){++actorStorageEpoch;await db.meta.put({key:ACTOR_EPOCH,value:epoch+1})}
  await clearActorStorage(u.id);
  await db.meta.put({key:'actor',value:{...safe,offline_until:Date.now()+24*3600000}});
  return true;
 });
}
export async function cachedUser():Promise<User|null>{const u=await readMeta('actor');return u&&u.offline_until>Date.now()?u:null}
// Every site the actor can capture for or sync tasks from; each needs its own cached configuration.
export const CATEGORY_RECHOOSE='The site no longer offers this category. Choose a current category before saving.';
export function preparedSiteIds(u:User):string[]{
 return [...new Set([...sitesFor(u,'field.sync'),...sitesFor(u,'report.create')].map(s=>s.site_id))];
}
// Refresh a still-editable draft's category choices when its site configuration changed. The selected
// category is never substituted: if the new revision no longer offers it, it stays selected and
// categoryOffered() blocks queueing until the reporter chooses an offered one.
export function draftWithConfig(d:Draft,cfg:any):Draft|null{
 if(!cfg||cfg.site_id!==d.site_id)return null;
 const options=cfg.configuration?.categories,revision=cfg.config_revision||1;
 if(!options?.length||(d.config_revision===revision&&d.category_options?.length))return null;
 return {...d,config_revision:revision,category_options:options};
}
export function categoryOffered(d:Pick<Draft,'category'|'category_options'>):boolean{
 return !d.category_options||d.category_options.some(c=>c.code===d.category);
}
// Apply a configuration refresh to the latest stored copy of a draft in one transaction, so edits saved
// meanwhile (e.g. by another tab or prepare()) are kept. Returns the latest editable draft, or null when
// it is missing, owned by someone else or no longer editable.
export async function applyDraftConfig(owner:string,draftId:string,cfg:any):Promise<Draft|null>{
 return db.transaction('rw',db.drafts,db.meta,async()=>{
  await assertActorWritable(owner);
  const stored=await db.drafts.get(draftId);
  if(!stored||stored.owner!==owner||stored.state!=='draft')return null;
  const updated=draftWithConfig(stored,cfg);
  if(updated)await db.drafts.put(updated);
  return updated||stored;
 });
}
export async function prepare(u:User){
 // Runs one at a time, so an older response can never overwrite a newer run's config or tasks.
 const run=prepareChain.catch(()=>{}).then(()=>prepareOnce(u));
 prepareChain=run;
 activePrepare=run;
 try{return await run}finally{if(activePrepare===run)activePrepare=null}
}
async function prepareOnce(u:User){
 const startEpoch=actorStorageEpoch;
 // The persisted epoch also catches a sign-out and re-sign-in of the same actor in another tab.
 const startStoredEpoch=await readActorEpoch();
 // Skipping silently would let callers report a preparation that never happened.
 if(!await clearActorStorage(u.id,true)||startEpoch!==actorStorageEpoch)throw new Error(t('error.signedOutPrepare'));
 const isStale=async()=>{
  if(startEpoch!==actorStorageEpoch||await readActorEpoch()!==startStoredEpoch)return true;
  const actor=await readMeta('actor');
  return !actor||actor.id!==u.id;
 };
 const siteIds=preparedSiteIds(u);if(!siteIds.length)return;
 await ensureOfflineShell();
 if(await isStale())return;
 // One unavailable site must not discard the others: keep every successful configuration and report
 // the failed sites afterwards. Readiness still requires all of them (see App).
 const results=await Promise.allSettled(siteIds.map(async siteId=>(await api('/bootstrap?site_id='+siteId)).data));
 if(await isStale())return;
 const prepared=siteIds.flatMap((siteId,i)=>{const r=results[i];return r.status==='fulfilled'?[[siteId,r.value] as const]:[]});
 const failed=siteIds.filter((_,i)=>results[i].status==='rejected');
 await db.transaction('rw',db.meta,db.drafts,async()=>{
  const actor=await db.meta.get('actor');
  if(startEpoch!==actorStorageEpoch||await readActorEpoch()!==startStoredEpoch||actor?.value?.id!==u.id)return;
  if(prepared.length)await db.meta.put({key:'config:'+u.id,value:prepared[0][1]});
  for(const [siteId,config] of prepared)await db.meta.put({key:'config:'+u.id+':'+siteId,value:config});
  const bySite=new Map(prepared);
  const drafts=await db.drafts.where('owner').equals(u.id).filter(d=>d.state==='draft').toArray();
  for(const d of drafts){const updated=draftWithConfig(d,bySite.get(d.site_id));if(updated)await db.drafts.put(updated)}
 });
 if(can(u,'task.assigned')){
  const ts=(await api('/tasks?mine=true')).data;
  if(await isStale())return;
  await db.transaction('rw',db.tasks,db.meta,async()=>{
   const actor=await db.meta.get('actor');
   if(startEpoch!==actorStorageEpoch||await readActorEpoch()!==startStoredEpoch||actor?.value?.id!==u.id)return;
   await db.tasks.where('owner').equals(u.id).delete();
   await db.tasks.bulkPut(ts.map((t:any)=>({id:t.id,owner:u.id,data:t,refreshed_at:new Date().toISOString()})));
  });
 }
 if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false);
 if(failed.length){
  const names=failed.map(id=>u.memberships.find(m=>m.site_id===id)?.site_name||id);
  const first=results.find(r=>r.status==='rejected') as PromiseRejectedResult|undefined;
  const error=new Error('Could not prepare '+names.join(', ')+'. Other sites were prepared; connect and prepare again.') as Error&{status?:number;failed_sites?:string[]};
  error.status=(first?.reason as any)?.status;error.failed_sites=failed;
  throw error;
 }
}
export async function offlineShellReady():Promise<boolean>{
 // The Android app carries its own shell; there is no service worker cache to wait for.
 if(nativeApp)return true;
 const worker=navigator.serviceWorker?.controller;if(!worker)return false;
 return new Promise(resolve=>{const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();resolve(false)},3000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data?.ready===true)};worker.postMessage({type:'CHECK_OFFLINE_SHELL'},[channel.port2])});
}
async function ensureOfflineShell(){
 if(nativeApp)return;
 if(!('serviceWorker' in navigator))throw new Error(t('error.shell'));
 await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
 // Installation and control can complete after sign-in. Bound the wait so a failed cache is visible.
 for(let attempt=0;attempt<30;attempt++){
  if(await offlineShellReady())return;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw new Error(t('error.shell'));
}
export function makeDraft(u:User,cfg?:any):Draft{
 const site_id=sitesFor(u,'report.create')[0]?.site_id||'';
 const valid=cfg?.site_id===site_id?cfg:undefined;
 const category_options=valid?.configuration?.categories;
 return {id:crypto.randomUUID(),owner:u.id,site_id,category:category_options?.[0]?.code||'dust_event',...(valid?{config_revision:valid.config_revision||1,category_options}:{}),observed_at:new Date().toISOString(),landmark_text:'',description:'',files:[],state:'draft',created_at:new Date().toISOString()};
}
export function toFiles(list:FileList|null):LocalFile[]{return Array.from(list||[]).map(f=>({id:crypto.randomUUID(),blob:f,name:f.name,mime:f.type,state:'local'}))}
export async function saveDraft(draft:Draft){await db.transaction('rw',db.drafts,db.meta,async()=>{
 await assertActorWritable(draft.owner);
 const old=await db.drafts.get(draft.id);
 // A late autosave or another open tab must never turn queued/received evidence back into a draft.
 if(old&&(old.owner!==draft.owner||old.state!=='draft'))return;
 await db.drafts.put(draft);await putMeta('working:'+draft.owner,draft.id);
})}
export function usableLocation(location:Draft['location']):boolean{
 return !!location&&Number.isFinite(location.longitude)&&Math.abs(location.longitude)<=180&&Number.isFinite(location.latitude)&&Math.abs(location.latitude)<=90&&Number.isFinite(location.accuracy_m)&&location.accuracy_m>=0&&location.accuracy_m<=100000&&['device_gps','manual_pin'].includes(location.source);
}
export function validatePhotos(files:LocalFile[]){
 if(files.length>3||files.some(f=>!['image/jpeg','image/png'].includes(f.mime)||f.blob.size===0||f.blob.size>5242880))throw new Error(t('error.photos'));
}
function reportPayload(draft:Draft){return {client_report_id:draft.id,site_id:draft.site_id,category:draft.category,observed_at:draft.observed_at,location:draft.location||null,landmark_text:draft.landmark_text,description:draft.description,schema_version:1,privacy_notice_version:'demo-1',...(draft.config_revision?{config_revision:draft.config_revision}:{})}}
export async function queueReport(draft:Draft){
 if(!draft.landmark_text.trim()&&!usableLocation(draft.location))throw new Error(t('error.requiredLocation'));
 if(draft.location&&!usableLocation(draft.location))throw new Error(t('error.location'));
 if(draft.description.length>2000||draft.landmark_text.length>500||!/^[a-z][a-z0-9_]{0,63}$/.test(draft.category))throw new Error(t('error.fields'));
 if(!categoryOffered(draft))throw new Error(CATEGORY_RECHOOSE);
 const observed=Date.parse(draft.observed_at);if(!Number.isFinite(observed)||observed>Date.now()+86400000)throw new Error(t('error.time'));
 validatePhotos(draft.files);
 await db.transaction('rw',db.drafts,db.outbox,db.meta,async()=>{
  await assertActorWritable(draft.owner);
  const old=await db.drafts.get(draft.id);const op=await db.outbox.get(draft.id);
  if(old&&(old.owner!==draft.owner||old.site_id!==draft.site_id))throw new Error(t('error.owner'));
  if(old&&old.state!=='draft')throw new Error(t('error.alreadySaved'));
  await db.drafts.put({...draft,state:old?.receipt?'received':'queued'});
  if(!op)await db.outbox.put({id:draft.id,owner:draft.owner,aggregate:draft.id,kind:'report',payload:reportPayload(draft),files:[],state:'queued',attempts:0,next_at:0,created_at:draft.created_at});
  else await db.outbox.update(op.id,{state:'queued',next_at:0,error:undefined});
  await db.meta.delete('working:'+draft.owner);
 });
}
export async function queueResult(u:User,task:any,payload:any,files:LocalFile[],closure:any){
 if(!mayRecordTask(u,task))throw new ApiError(403,t('error.taskRole'));
 const aggregate=task.id+':'+task.version;
 let id='';
 await db.transaction('rw',db.outbox,db.meta,async()=>{
  await assertActorWritable(u.id);
  const old=await db.outbox.where('aggregate').equals(aggregate).first();if(old)throw new Error(t('error.taskIntentExists'));
  id=crypto.randomUUID();await db.outbox.put({id,owner:u.id,aggregate,kind:'result',payload,files,state:'queued',attempts:0,next_at:0,created_at:new Date().toISOString(),task_id:task.id,report_id:task.primary_report_id,closure,closure_id:crypto.randomUUID()});await db.meta.delete('taskwork:'+u.id+':'+task.id);
 });return id;
}
let activeSync:Promise<void>|null=null;
let activeEdit:Promise<unknown>|null=null;
export const syncEvents=new EventTarget();
const syncChannel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('shield-field-changes'):null;
if(syncChannel)syncChannel.onmessage=()=>syncEvents.dispatchEvent(new Event('change'));
const emit=()=>{syncEvents.dispatchEvent(new Event('change'));syncChannel?.postMessage('changed')};
const AUTH_STORAGE_KEY='shield:auth-signout';
const authChannel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('shield-auth'):null;
export function broadcastSignOut(actorId?:string){
 const payload={type:'signout',actorId:actorId||'',at:Date.now(),nonce:Math.random()};
 try{authChannel?.postMessage(payload)}catch{}
 try{localStorage.setItem(AUTH_STORAGE_KEY,JSON.stringify(payload))}catch{}
}
export function onSignOutSignal(handler:(actorId?:string)=>void){
 const onChannel=(e:MessageEvent)=>{if(e.data?.type==='signout')handler(e.data.actorId||undefined)};
 const onStorage=(e:StorageEvent)=>{if(e.key!==AUTH_STORAGE_KEY||!e.newValue)return;try{const parsed=JSON.parse(e.newValue);if(parsed?.type==='signout')handler(parsed.actorId||undefined)}catch{handler()}};
 authChannel?.addEventListener('message',onChannel);
 window.addEventListener('storage',onStorage);
 return ()=>{authChannel?.removeEventListener('message',onChannel);window.removeEventListener('storage',onStorage)};
}
export async function pauseForSignIn(owner:string,message:string){
 await db.transaction('rw',db.outbox,db.meta,async()=>{
  await putMeta('sync-pause:'+owner,message);
  await db.outbox.where('owner').equals(owner).filter(op=>op.state!=='blocked').modify({state:'auth_required',error:message});
 });emit();
}
export async function resumeSync(owner:string){
 await db.transaction('rw',db.outbox,db.meta,async()=>{
  await db.meta.delete('sync-pause:'+owner);
  await db.outbox.where('owner').equals(owner).filter(op=>op.state==='auth_required').modify({state:'queued',next_at:0,error:undefined});
 });emit();
}
async function uploadFiles(files:LocalFile[],rid:string,purpose:string,task?:string,persist?:(files:LocalFile[])=>Promise<any>){
 for(const f of files){
  if(f.state==='ready')continue;
  const r=(await post('/reports/'+rid+'/media',{client_media_id:f.id,mime:f.mime,size_bytes:f.blob.size,purpose,...(task?{task_id:task}:{})},f.id)).data;
  f.media_id=r.media_id;f.state=r.state;await persist?.(files);
  if(['rejected','expired'].includes(r.state)){f.error=r.state==='expired'?t('error.photoExpired'):t('error.photoRejectedTask');await persist?.(files);throw new ApiError(422,f.error)}
  if(['reserved','uploading'].includes(r.state)){
   const chunkBytes=r.upload_chunk_bytes;
   if(Number.isInteger(chunkBytes)&&chunkBytes>0&&chunkBytes<=3*1024*1024&&f.blob.size>chunkBytes){
    for(let offset=0;offset<f.blob.size;offset+=chunkBytes){
     await api(r.upload_url+'&chunk_offset='+offset,{method:'PUT',body:f.blob.slice(offset,offset+chunkBytes,f.mime),headers:{'Content-Type':f.mime}});
    }
   }else await api(r.upload_url,{method:'PUT',body:f.blob,headers:{'Content-Type':f.mime}});
  }
  await post('/media/'+r.media_id+'/complete',{},f.id);
  const path=task?'/tasks/'+task:'/reports/'+rid;
  for(let n=0;n<10;n++){
   const view=(await api(path)).data;const m=view.media.find((m:any)=>m.id===f.media_id);f.state=m?.state||'quarantined';await persist?.(files);
   if(f.state==='ready')break;if(f.state==='rejected'){f.error=t('error.photoRejected');await persist?.(files);throw new ApiError(422,f.error)}
   await new Promise(r=>setTimeout(r,200));
  }
  if(f.state!=='ready')throw new ApiError(503,t('error.photoPending'));
 }
 return files.map(f=>f.media_id!);
}
const MAX_SERVER_ATTEMPTS=12;
const PERMANENT_STATUSES=new Set([400,403,404,409,413,415,422]);
async function sendQueued(owner:string,manual:boolean){
 const startEpoch=await readActorEpoch();
 if(!manual&&await readMeta('sync-pause:'+owner))return;
 const ops=(await db.outbox.where('owner').equals(owner).toArray()).filter(op=>manual||(op.state!=='blocked'&&op.state!=='auth_required'&&op.next_at<=Date.now())).sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id)).slice(0,50);
 if(!ops.length&&!manual)return;
 let u:User;
 try{u=await getSession();if(u.id!==owner)throw new ApiError(403,t('error.originalAuthor'))}catch(e){if(e instanceof ApiError&&[401,403].includes(e.status))await pauseForSignIn(owner,e.message);throw e}
 // Another tab signed out after this pass began: send nothing and write nothing back as u.
 if(!await cacheUser(u,startEpoch))throw new ApiError(401,t('error.signedOutSend'));
 await resumeSync(owner);
 for(const snapshot of ops){
  const op=await db.outbox.get(snapshot.id);
  if(!op||op.owner!==owner||(!manual&&(op.state==='blocked'||op.state==='auth_required'||op.next_at>Date.now())))continue;
  const claimed=await db.outbox.where('id').equals(snapshot.id).filter(row=>row.owner===owner&&(manual||(row.state!=='blocked'&&row.state!=='auth_required'&&row.next_at<=Date.now()))).first();
  if(!claimed)continue;
  if(claimed.state!=='sending'){await db.outbox.update(claimed.id,{state:'sending',error:undefined});emit()}
  try{
   if(op.kind==='report'){
    const draft=await db.drafts.get(op.aggregate);
    if(!draft||draft.owner!==owner)throw new ApiError(409,t('error.sourceUnavailable'));
    if(!draft.receipt){
     // Upgrade legacy outbox entries once, before any network write. New entries snapshot at save.
     if(!op.payload?.client_report_id){op.payload=reportPayload(draft);await db.outbox.update(op.id,{payload:op.payload})}
     const receipt=(await post('/reports',op.payload,op.id)).data;
     await db.drafts.update(draft.id,{receipt,state:'received'});draft.receipt=receipt;emit();
    }
    await uploadFiles(draft.files,draft.receipt.report_id,'source',undefined,files=>db.drafts.update(draft.id,{files}));
    const server=(await api('/reports/'+draft.receipt.report_id)).data;await db.drafts.update(draft.id,{server,state:'received',refreshed_at:new Date().toISOString()});
   }else{
    if(!op.result){
     const isAction=op.payload.action_type!==undefined;
     const ids=await uploadFiles(op.files,op.report_id!,isAction?'action_evidence':'inspection_evidence',op.task_id,files=>db.outbox.update(op.id,{files}));
     const result=(await post('/tasks/'+op.task_id+(isAction?'/actions':'/inspections'),{...op.payload,evidence_media_ids:ids},op.id)).data;
     op.result=result;await db.outbox.update(op.id,{result});emit();
    }
    if(op.closure)await post('/cases/'+op.result.case_id+'/closure-requests',{...op.closure,expected_version:op.result.case_version,evidence_media_ids:op.files.filter(f=>f.state==='ready').map(f=>f.media_id)},op.closure_id);
   }
   await db.transaction('rw',db.outbox,db.meta,async()=>{await db.outbox.delete(op.id);await putMeta('last-sync:'+owner,new Date().toISOString())});
  }catch(err){
   const partial=op.result?'Result recorded; review request pending. ':'';
   // A local fault (storage quota, corrupt record) will not clear by itself: surface it instead of retrying forever.
   if(!(err instanceof ApiError)){
    await db.outbox.update(op.id,{state:'blocked',last_status:undefined,attempts:op.attempts+1,next_at:Date.now(),error:partial+((err as Error)?.message||String(err))});emit();
    continue;
   }
   const e=err;
   if(e.status===401){await pauseForSignIn(owner,e.message);throw e}
   // A manual pass is the user's explicit retry, so it starts a fresh server-fault budget.
   const attempts=op.attempts+1;
   // Offline (status 0) never spends the server-fault budget: field devices may stay offline for days.
   const serverFailures=(manual&&op.state==='blocked'?0:op.server_failures||0)+(e.status===0?0:1);
   const permanent=PERMANENT_STATUSES.has(e.status);
   const exhausted=serverFailures>=MAX_SERVER_ATTEMPTS;
   const blocked=permanent||exhausted;
   await db.outbox.update(op.id,{state:blocked?'blocked':'queued',last_status:e.status,attempts,server_failures:serverFailures,next_at:blocked?Date.now():Date.now()+Math.min(300000,2000*2**Math.min(attempts-1,8)+Math.random()*1000),error:(exhausted&&!permanent?t('sync.retryLimit')+' ':'')+partial+e.message});emit();
   if(e.status===403)break;
  }
 }
 await refreshOwn(u);
}
export async function syncAll(owner:string,manual=true){
 while(activeEdit||activeSync){
  if(!manual)return;
  if(activeEdit)await activeEdit.catch(()=>{});
  if(activeSync)await activeSync.catch(()=>{});
 }
 const run=async()=>{
  // Manual intent waits for active tabs; automatic passes skip a busy lock.
  if(navigator.locks)await navigator.locks.request('shield-sync:'+owner,manual?{}:{ifAvailable:true},lock=>lock?sendQueued(owner,manual):undefined);
  else await sendQueued(owner,manual);
 };
 activeSync=run().finally(()=>{activeSync=null;if(manual)emit()});if(manual)emit();
 return activeSync;
}
let refreshChain:Promise<void>=Promise.resolve();
export async function refreshOwn(u:User){
 const epoch=await readActorEpoch();
 const run=refreshChain.catch(()=>{}).then(()=>refreshIncremental(u,epoch));
 refreshChain=run;return run;
}
async function refreshIncremental(u:User,epoch:number){
 const key='sync-cursor:'+u.id;
 let cursor=await readMeta(key) as string|undefined;
 for(let page=0;page<20;page++){
  let data:any;
  try{data=await api('/sync/changes'+(cursor?'?since='+encodeURIComponent(cursor):''))}
  catch(e){
   if(e instanceof ApiError&&e.status===404){await refreshOwnLegacy(u,epoch);return}
   if(e instanceof ApiError&&[401,403,409].includes(e.status)){await purgeDownloaded(u.id,epoch);}
   if(e instanceof ApiError&&e.status===409&&cursor){cursor=undefined;continue}
   throw e;
  }
  await db.transaction('rw',db.drafts,db.tasks,db.meta,db.outbox,async()=>{
   if(await readActorEpoch()!==epoch||(await db.meta.get('actor'))?.value?.id!==u.id)throw new ApiError(401,'Sign in again to refresh your saved reports.');
   if(data.reset){
    const pending=new Set((await db.outbox.where('owner').equals(u.id).toArray()).map(op=>op.aggregate));
    await db.drafts.filter(d=>d.owner===u.id&&d.state==='received'&&!pending.has(d.id)).delete();
   }
   for(const server of data.data){
   const old=await db.drafts.get(server.client_report_id);
   if(old&&old.owner!==u.id)throw new ApiError(409,'A local receipt ID belongs to another author. Its records have been retained.');
   await db.drafts.put(old?{...old,server,state:'received',refreshed_at:new Date().toISOString(),receipt:old.receipt||{report_id:server.id,case_id:server.case_id,received_at:server.received_at}}:{id:server.client_report_id,owner:u.id,site_id:server.site_id,category:server.category,landmark_text:server.landmark_text,observed_at:server.observed_at,description:server.description,files:[],state:'received',created_at:server.received_at,refreshed_at:new Date().toISOString(),server,receipt:{report_id:server.id,case_id:server.case_id,received_at:server.received_at}});
  }
   // A completed incremental sync confirms every unchanged received report is current as of now.
   if(!data.has_more){const checked=new Date().toISOString();await db.drafts.filter(d=>d.owner===u.id&&d.state==='received').modify({refreshed_at:checked})}
   await db.meta.put({key,value:data.cursor});
  });
  cursor=data.cursor;
  if(!data.has_more)break;
 }
 emit();
}
async function purgeDownloaded(owner:string,epoch:number){
 await db.transaction('rw',db.drafts,db.tasks,db.meta,db.outbox,async()=>{
  if(await readActorEpoch()!==epoch||(await db.meta.get('actor'))?.value?.id!==owner)return;
  const pending=new Set((await db.outbox.where('owner').equals(owner).toArray()).map(op=>op.aggregate));
  await db.drafts.filter(d=>d.owner===owner&&d.state==='received'&&!pending.has(d.id)).delete();
  await db.tasks.where('owner').equals(owner).delete();
  await db.meta.filter(e=>e.key==='sync-cursor:'+owner||e.key==='config:'+owner||e.key.startsWith('config:'+owner+':')).delete();
 });
}
async function refreshOwnLegacy(u:User,epoch:number){
 let cursor:string|null=null;
 for(let page=0;page<20;page++){
  const data:any=await api('/reports?mine=true'+(cursor?'&cursor='+cursor:''));
  await db.transaction('rw',db.drafts,db.meta,async()=>{
   if(await readActorEpoch()!==epoch||(await db.meta.get('actor'))?.value?.id!==u.id)throw new ApiError(401,t('error.signedOutRefresh'));
   for(const server of data.data){
   const old=await db.drafts.get(server.client_report_id);
   if(old&&old.owner!==u.id)throw new ApiError(409,t('error.receiptOwner'));
   await db.drafts.put(old?{...old,server,state:'received',refreshed_at:new Date().toISOString(),receipt:old.receipt||{report_id:server.id,case_id:server.case_id,received_at:server.received_at}}:{id:server.client_report_id,owner:u.id,site_id:server.site_id,category:server.category,landmark_text:server.landmark_text,observed_at:server.observed_at,description:server.description,files:[],state:'received',created_at:server.received_at,refreshed_at:new Date().toISOString(),server,receipt:{report_id:server.id,case_id:server.case_id,received_at:server.received_at}});
  }})
  cursor=data.next_cursor;if(!cursor)break;
 }
 emit();
}
async function editMediaWhenIdle<T>(owner:string,edit:()=>Promise<T>):Promise<T>{
 while(activeSync||activeEdit){
  if(activeSync)await activeSync.catch(()=>{});
  if(activeEdit)await activeEdit.catch(()=>{});
 }
 const run=()=>navigator.locks?navigator.locks.request('shield-sync:'+owner,edit):edit();
 const pending=run();
 activeEdit=pending;
 try{return await pending}finally{if(activeEdit===pending)activeEdit=null}
}
export async function replacePhotos(draft:Draft,files:LocalFile[]){
 await editMediaWhenIdle(draft.owner,()=>db.transaction('rw',db.drafts,db.outbox,async()=>{
  const current=await db.drafts.get(draft.id);
  if(!current||current.owner!==draft.owner||!current.receipt)throw new Error(t('error.owner'));
  const photos=[...current.files.filter(f=>!['rejected','expired'].includes(f.state||'')),...files];validatePhotos(photos);
  await db.drafts.update(current.id,{files:photos});
  const op=await db.outbox.get(current.id);
  if(op)await db.outbox.update(op.id,{state:'queued',next_at:0,error:undefined});
  else await db.outbox.put({id:current.id,owner:current.owner,aggregate:current.id,kind:'report',payload:{},files:[],state:'queued',attempts:0,next_at:0,created_at:current.created_at});
 }));emit();
}
export async function replaceResultPhotos(owner:string,id:string,files:LocalFile[]){
 await editMediaWhenIdle(owner,()=>db.transaction('rw',db.outbox,async()=>{
  const op=await db.outbox.get(id);
  if(!op||op.owner!==owner||op.kind!=='result'||op.result||op.state!=='blocked'||!op.files.some(f=>['rejected','expired'].includes(f.state||'')))throw new Error(t('error.replaceProof'));
  const photos=[...op.files.filter(f=>!['rejected','expired'].includes(f.state||'')),...files];validatePhotos(photos);
  if(!photos.length&&!op.closure?.exception_reason?.trim())throw new Error(t('error.replaceProofReason'));
  await db.outbox.update(id,{files:photos,state:'queued',next_at:0,error:undefined});
 }));emit();
}
export async function reconcileTaskIntent(owner:string,id:string){
 return editMediaWhenIdle(owner,async()=>{
 const saved=await db.outbox.get(id);
 if(!saved?.task_id||saved.owner!==owner)throw new Error(t('error.ownTaskIntent'));
 const current=(await api('/tasks/'+saved.task_id)).data;
 if(!['assigned','rework','in_progress'].includes(current.status))throw new Error(t('error.taskMayExist'));
 await db.transaction('rw',db.outbox,db.meta,async()=>{
  const op=await db.outbox.get(id);
  if(!op||op.owner!==owner||op.kind!=='result'||op.result||op.state!=='blocked'||![409,422].includes(op.last_status||0))throw new Error(t('error.reconcileOnly'));
  const at=new Date(op.payload.visited_at||op.payload.occurred_at);
  const form={finding:op.payload.finding||'visible_dust_observed',note:op.payload.note,at:new Date(at.getTime()-at.getTimezoneOffset()*60000).toISOString().slice(0,16),exception:op.closure?.exception_reason||''};
  await putMeta('retired-op:'+owner+':'+op.id,{...op,retired_at:new Date().toISOString()});
  await putMeta('taskwork:'+owner+':'+op.task_id,{form,files:op.files,visitLocation:op.payload.location||null,base_version:current.version,reconciled_from:op.id});
  await db.outbox.delete(op.id);
 });emit();return saved.task_id;
 });
}
export async function reconcileClosureIntent(owner:string,id:string,exceptionReason?:string):Promise<'retired'|'requeued'>{
 return editMediaWhenIdle(owner,async()=>{
  const saved=await db.outbox.get(id);
  if(!saved?.task_id||saved.owner!==owner||saved.kind!=='result'||!saved.result||!saved.closure||saved.state!=='blocked'||![409,422].includes(saved.last_status||0))throw new Error(t('error.reconcileOnly'));
  const current=(await api('/tasks/'+saved.task_id)).data;
  if(['closure_review','closed'].includes(current.case_status)){
   await db.transaction('rw',db.outbox,db.meta,async()=>{
    const op=await db.outbox.get(id);
    if(!op||op.owner!==owner||!op.result||!op.closure)return;
    await putMeta('retired-op:'+owner+':'+op.id,{...op,retired_at:new Date().toISOString()});
    await db.outbox.delete(op.id);
   });
   emit();return 'retired';
  }
  if(!['inspected','mitigation_pending'].includes(current.case_status))throw new Error(t('error.closureNotPending'));
  const serverMedia=new Map<string,string>((current.media||[]).map((m:any)=>[m.id,m.state]));
  await db.transaction('rw',db.outbox,async()=>{
   const op=await db.outbox.get(id);
   if(!op||op.owner!==owner||op.kind!=='result'||!op.result||!op.closure||op.state!=='blocked'||![409,422].includes(op.last_status||0))throw new Error(t('error.reconcileOnly'));
   const files=op.files.map(f=>f.media_id&&serverMedia.has(f.media_id)?{...f,state:serverMedia.get(f.media_id) as LocalFile['state']}:f);
   const readyPhotos=files.filter(f=>f.state==='ready'&&f.media_id);
   const nextReason=exceptionReason!==undefined?exceptionReason.trim():(op.closure.exception_reason||'').trim();
   if(op.payload.action_type!==undefined&&!readyPhotos.length&&!nextReason)throw new Error(t('error.replaceProofReason'));
   await db.outbox.update(op.id,{
    files,
    result:{...op.result,case_version:current.case_version},
    closure:exceptionReason!==undefined?{...op.closure,exception_reason:nextReason}:op.closure,
    closure_id:crypto.randomUUID(),
    state:'queued',
    last_status:undefined,
    server_failures:0,
    next_at:0,
    error:undefined,
   });
  });
  emit();return 'requeued';
 });
}
