import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api,post,type User} from './api';
import {can,roleLabels} from './permissions';
import {isValidBoundaryGeoJson} from './geofence';

type PendingKey={target:string;body:string;key:string}|undefined;
function stableKey(ref:{current:PendingKey},target:string,body:unknown){
 const serialized=JSON.stringify(body);
 if(ref.current?.target!==target||ref.current.body!==serialized)ref.current={target,body:serialized,key:crypto.randomUUID()};
 return ref.current.key;
}

type Invite={id:string;email:string;display_name:string;role:string;status:string;version:number;reason:string;last_error?:string;expires_at:string;last_sent_at?:string};
export function InvitationPanel({site,user}:{site:string;user:User}){
 const [items,setItems]=useState<Invite[]>([]),[email,setEmail]=useState(''),[name,setName]=useState(''),[role,setRole]=useState('reporter'),[reason,setReason]=useState(''),[actionReason,setActionReason]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0),[loading,setLoading]=useState(true);
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[cursor,setCursor]=useState(''),[next,setNext]=useState('');
 const operation=useRef<{body:string;create:string;send:string}|undefined>(undefined);
 const actionOp=useRef<PendingKey>(undefined);
 useEffect(()=>{const controller=new AbortController();setItems([]);setLoading(true);void api('/access/invitations?'+new URLSearchParams({site_id:site,q:search,...(cursor?{cursor}:{})}),{signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setItems(r.data);setNext(r.next_cursor||'')}}).catch(e=>{if(!controller.signal.aborted)setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[site,tick,search,cursor]);
 async function invite(event:FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setMessage('');
  const body={site_id:site,email:email.trim().toLowerCase(),display_name:name.trim(),role,reason:reason.trim()},serialized=JSON.stringify(body);
  if(operation.current?.body!==serialized)operation.current={body:serialized,create:crypto.randomUUID(),send:crypto.randomUUID()};
  try{const created=await post('/access/invitations',body,operation.current.create);const sent=await post('/access/invitations/'+created.data.id+'/send',{expected_version:created.data.version,reason:body.reason},operation.current.send);setMessage(sent.data.status==='sent'?'Invitation email requested. The recipient must verify their email and explicitly accept site access.':'Invitation saved. Email delivery needs attention; inspect its status below.');setEmail('');setName('');setReason('');operation.current=undefined;setTick(x=>x+1)}catch(e){setError((e as Error).message);setTick(x=>x+1)}finally{setBusy(false)}
 }
 async function change(item:Invite,action:string){if(busy||!actionReason.trim())return;setBusy(true);setError('');setMessage('');try{const path='/access/invitations/'+item.id+'/'+action,body={expected_version:item.version,reason:actionReason.trim()};await post(path,body,stableKey(actionOp,path,body));actionOp.current=undefined;setMessage(action==='revoke'?'Invitation revoked. It can no longer grant access.':action==='reauthorize'?'Invitation reauthorized under the current site administrator.':'Explicit delivery attempt recorded. Check the current status.');setActionReason('');setTick(x=>x+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 if(!can(user,'access.manage',site))return null;
 return <section className="panel"><h2>Create a user &amp; assign a role</h2><p>Choose the recipient’s role for this site. Access starts only after verified acceptance. Existing organization accounts use the membership controls below. Existing personal accounts can accept an invitation from their dashboard.</p>
 {error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
 <form className="access-form" onSubmit={invite}>
 <label>New user email<input type="email" required maxLength={200} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
 <label>New user name<input required maxLength={120} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
 <label>Invitation role<select aria-label="Invitation role" value={role} disabled={busy} onChange={e=>setRole(e.target.value)}>{Object.entries(roleLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
 <label>Invitation reason<textarea required maxLength={2000} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
 <button className="button" disabled={busy||!navigator.onLine||!email.trim()||!name.trim()||!reason.trim()}>{busy?'Recording invitation…':'Create user & send invitation'}</button></form>
 <h3>Invitation status</h3><form className="access-search" onSubmit={e=>{e.preventDefault();setCursor('');setSearch(query.trim())}}><label>Find invitation<input maxLength={200} value={query} onChange={e=>setQuery(e.target.value)}/></label><button className="button secondary">Search invitations</button></form><button className="button secondary" disabled={busy} onClick={()=>setTick(x=>x+1)}>Refresh invitations</button>{loading&&<p role="status">Loading invitations…</p>}{!loading&&!items.length&&<p>No invitations at this site.</p>}
 <label>Reason for invitation action<input value={actionReason} maxLength={2000} disabled={busy} onChange={e=>setActionReason(e.target.value)}/></label>
 <div className="access-accounts">{items.map(item=><article className="panel" key={item.id}><h3>{item.display_name}</h3><p>{item.email} · {roleLabels[item.role]}</p><p>{item.status.replaceAll('_',' ')} · revision {item.version}</p><p className="small">Expires {new Date(item.expires_at).toLocaleString('en-IN')}</p>{item.last_error&&<p className="notice">{item.last_error}</p>}{!['accepted','revoked'].includes(item.status)&&<div className="access-pagination"><button className="button secondary" disabled={busy||!actionReason.trim()||(item.status==='sending'&&Date.now()-Date.parse(item.last_sent_at||'')<120000)} onClick={()=>void change(item,'send')}>Send invitation again</button><button className="button secondary" disabled={busy||!actionReason.trim()} onClick={()=>void change(item,'reauthorize')}>Reauthorize invitation</button><button className="button secondary" disabled={busy||!actionReason.trim()} onClick={()=>void change(item,'revoke')}>Revoke invitation</button></div>}</article>)}</div><div className="access-pagination"><button className="button secondary" disabled={!cursor||busy} onClick={()=>setCursor('')}>First invitations</button><button className="button secondary" disabled={!next||busy} onClick={()=>setCursor(next)}>Next invitations</button></div>
 </section>
}

type Choice={code:string;label:string};
const optionalFeatures:[string,string][]=[['priority_rules','Explainable inspection priority'],['related_observations','Related observations'],['observation_map','Approximate observation map'],['visual_cue_ai','Visual-cue status']];
type Configuration={features?:Record<string,boolean>;categories:Choice[];action_types:Choice[];inspection_due_hours:number;mitigation_due_hours:number;response_contact:string};
type Proposal={version:number;base_version:number;configuration:Configuration;reason:string;actor_id:string;status:'pending'|'published'|'superseded'|'rejected'|'withdrawn'};
type Owner={user_id:string;display_name:string;active:boolean;version:number};
type ConfigData={version:number;configuration:Configuration;proposals:Proposal[];owners:Owner[];publications:{version:number;reason:string;published_at:string}[]};
function choices(text:string):Choice[]{return text.split('\n').filter(x=>x.trim()).map(line=>{const at=line.indexOf('=');if(at<1)throw new Error('Use one code = label per line.');return {code:line.slice(0,at).trim(),label:line.slice(at+1).trim()}})}
function lines(values:Choice[]){return values.map(c=>c.code+' = '+c.label).join('\n')}
export function ConfigurationEditor({site,user}:{site:string;user:User}){
 const [data,setData]=useState<ConfigData|null>(null),[category,setCategory]=useState(''),[actions,setActions]=useState(''),[inspection,setInspection]=useState(24),[mitigation,setMitigation]=useState(48),[contact,setContact]=useState(''),[reason,setReason]=useState(''),[approval,setApproval]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
 const [features,setFeatures]=useState<Record<string,boolean>>({});
 const op=useRef<{body:string;key:string}|undefined>(undefined);
 const decisionOp=useRef<PendingKey>(undefined);
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');void api('/sites/'+site+'/configuration',{signal:controller.signal}).then(r=>{if(controller.signal.aborted)return;setData(r.data);setCategory(lines(r.data.configuration.categories));setActions(lines(r.data.configuration.action_types));setInspection(r.data.configuration.inspection_due_hours);setMitigation(r.data.configuration.mitigation_due_hours);setContact(r.data.configuration.response_contact);setFeatures(r.data.configuration.features||{})}).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[site,tick]);
 async function submit(event:FormEvent){event.preventDefault();if(!data||busy)return;setError('');setBusy(true);try{const body={expected_version:data.version,reason:reason.trim(),configuration:{features,categories:choices(category),action_types:choices(actions),inspection_due_hours:inspection,mitigation_due_hours:mitigation,response_contact:contact.trim()}},serialized=JSON.stringify(body);if(op.current?.body!==serialized)op.current={body:serialized,key:crypto.randomUUID()};await post('/sites/'+site+'/configuration/proposals',body,op.current.key);setMessage('Proposal saved. The site owner must review and publish it before it changes field forms.');setReason('');op.current=undefined;setTick(x=>x+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function decide(proposal:Proposal,decision:'withdrawn'|'rejected'){if(!data||busy||!approval.trim())return;setBusy(true);setError('');try{const path='/sites/'+site+'/configuration/'+proposal.version+'/decision',body={expected_version:data.version,reason:approval.trim(),decision};await post(path,body,stableKey(decisionOp,path,body));decisionOp.current=undefined;setMessage('Proposal '+decision+'. The published configuration is unchanged.');setApproval('');setTick(x=>x+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function publish(proposal:Proposal){if(!data||busy||!approval.trim())return;setBusy(true);setError('');try{const path='/sites/'+site+'/configuration/'+proposal.version+'/publish',body={expected_version:data.version,reason:approval.trim()};await post(path,body,stableKey(decisionOp,path,body));decisionOp.current=undefined;setMessage('Configuration revision '+proposal.version+' published. Earlier saved revisions remain valid for offline drafts.');setApproval('');setTick(x=>x+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <><section className="panel"><h2>Approved configuration</h2>{error&&<p role="alert" className="notice error">{error} <button className="button secondary" onClick={()=>setTick(x=>x+1)}>Refresh configuration</button></p>}{message&&<p className="notice" role="status">{message}</p>}{!data&&!error&&<p role="status">Loading site configuration…</p>}{data&&<>
 <p>Published revision {data.version}. Configuration ownership is separate from review/closure authority. Published revisions and proposals are retained in the audit history.</p>
 {can(user,'settings.write',site)?<form className="access-form" onSubmit={submit}><label>Report categories<textarea required value={category} onChange={e=>setCategory(e.target.value)} disabled={busy}/></label><p className="small">One code = label per line. Example: dust_event = Suspected dust event. Codes stay attached to existing evidence; removed choices remain valid in earlier saved revisions.</p><label>Approved action types<textarea required value={actions} onChange={e=>setActions(e.target.value)} disabled={busy}/></label><label>Default inspection due hours<input type="number" min={1} max={720} required value={inspection} onChange={e=>setInspection(Number(e.target.value))} disabled={busy}/></label><label>Default mitigation due hours<input type="number" min={1} max={720} required value={mitigation} onChange={e=>setMitigation(Number(e.target.value))} disabled={busy}/></label><label>Response contact or instructions<input maxLength={300} value={contact} onChange={e=>setContact(e.target.value)} disabled={busy}/></label><fieldset><legend>Optional review tools (default off)</legend>{optionalFeatures.map(([key,label])=><label key={key}><input type="checkbox" checked={features[key]||false} disabled={busy} onChange={e=>setFeatures(x=>({...x,[key]:e.target.checked}))}/>{label}</label>)}</fieldset><label>Configuration change reason<textarea required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><button className="button" disabled={busy||!reason.trim()||!navigator.onLine}>Submit configuration proposal</button></form>:<p>{lines(data.configuration.categories)} · {lines(data.configuration.action_types)}</p>}
 <h3>Configuration proposals</h3><label>Publication approval reason<input maxLength={2000} value={approval} onChange={e=>setApproval(e.target.value)} disabled={busy}/></label><p>Use this reason for publication, rejection or withdrawal. A different designated owner must approve publication.</p>
 {!data.proposals.some(p=>p.status==='pending')&&<p>No pending proposals.</p>}
 {data.proposals.filter(p=>p.status==='pending').map(proposal=><article className="panel" key={proposal.version}>
  <h3>Configuration revision {proposal.version}</h3><p>Based on revision {proposal.base_version} · {proposal.reason}</p>
  <dl><dt>Categories</dt><dd>{lines(proposal.configuration.categories)}</dd><dt>Action types</dt><dd>{lines(proposal.configuration.action_types)}</dd><dt>Inspection / mitigation due</dt><dd>{proposal.configuration.inspection_due_hours} / {proposal.configuration.mitigation_due_hours} hours</dd><dt>Response contact</dt><dd>{proposal.configuration.response_contact||'None recorded'}</dd><dt>Optional review tools</dt><dd>{optionalFeatures.map(([key,label])=>`${label}: ${proposal.configuration.features?.[key]?'On':'Off'}`).join('\n')}</dd></dl>
  {can(user,'settings.approve',site)&&<button className="button" disabled={busy||!approval.trim()||proposal.actor_id===user.id||!navigator.onLine} onClick={()=>void publish(proposal)}>Publish revision {proposal.version}</button>}
  {proposal.actor_id===user.id?<><p>Another configuration owner must review your proposal.</p><button className="button secondary" disabled={busy||!approval.trim()} onClick={()=>void decide(proposal,'withdrawn')}>Withdraw revision {proposal.version}</button></>:can(user,'settings.approve',site)&&<button className="button secondary" disabled={busy||!approval.trim()} onClick={()=>void decide(proposal,'rejected')}>Reject revision {proposal.version}</button>}
 </article>)}
 <details><summary>Proposal history</summary>{data.proposals.filter(p=>p.status!=='pending').map(p=><p key={p.version}>Revision {p.version} · {p.status} · {p.reason}</p>)}</details>
 <h3>Configuration owners</h3>{data.owners.map(owner=><p key={owner.user_id}>{owner.display_name} · {owner.active?'Active owner':'Revoked owner'}</p>)}
 {can(user,'access.manage',site)&&<OwnerManagement key={site} site={site} user={user} owners={data.owners} onChange={()=>setTick(x=>x+1)}/>}
 <h3>Publication history</h3>{data.publications.map(p=><p key={p.version}>Revision {p.version} · {p.reason} · {new Date(p.published_at).toLocaleString('en-IN')}</p>)}
 </>}</section>
 <GeofenceEditor site={site} user={user}/></>
}

function OwnerManagement({site,user,owners,onChange}:{site:string;user:User;owners:Owner[];onChange:()=>void}){
 const [accounts,setAccounts]=useState<{id:string;display_name:string;identifier:string}[]>([]),[query,setQuery]=useState(''),[selected,setSelected]=useState(''),[active,setActive]=useState(true),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const operation=useRef<{body:string;key:string}|undefined>(undefined);
 async function load(){setBusy(true);setError('');try{const result=await api('/access?site_id='+site+'&q='+encodeURIComponent(query));setAccounts(result.data.users)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function save(event:FormEvent){event.preventDefault();if(busy||!selected||selected===user.id)return;setBusy(true);setError('');try{const body={user_id:selected,active,expected_version:owners.find(owner=>owner.user_id===selected)?.version||0,reason:reason.trim()},serialized=JSON.stringify(body);if(operation.current?.body!==serialized)operation.current={body:serialized,key:crypto.randomUUID()};await post('/sites/'+site+'/configuration/owners',body,operation.current.key);operation.current=undefined;setReason('');onChange()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel"><h4>Manage owner designations</h4><p>Choose another active site member. Self-designation and removal of the final active owner are blocked.</p>{error&&<p role="alert">{error}</p>}<label>Find an owner candidate<input value={query} onChange={e=>setQuery(e.target.value)}/></label><button className="button secondary" disabled={busy} onClick={()=>void load()}>Find accounts</button><form className="access-form" onSubmit={save}><label>Owner candidate<select value={selected} onChange={e=>{setSelected(e.target.value);setActive(owners.find(owner=>owner.user_id===e.target.value)?.active??true)}}><option value="">Choose an account</option>{accounts.filter(account=>account.id!==user.id).map(account=><option key={account.id} value={account.id}>{account.display_name} · {account.identifier}</option>)}</select></label><label><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active configuration owner</label><label>Ownership change reason<textarea required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="button" disabled={busy||!selected||!reason.trim()||selected===user.id}>Save owner designation</button></form></section>
}

type SensitivePlace={id:string;name:string;kind:string;longitude:number;latitude:number;source:string;verified:boolean;verified_at?:string|null;verified_by?:string|null;actor_id?:string|null};
type GeofenceProposal={id:string;action:'set_boundary'|'remove_place';boundary_geojson?:unknown;buffer_m?:number|null;boundary_source?:string|null;place_id?:string|null;place_name?:string|null;actor_id:string;reason:string;created_at:string;status:'pending'|'approved'|'rejected'|'withdrawn'|'superseded';decided_at?:string|null;decision_reason?:string|null};
function describeProposal(p:GeofenceProposal){return p.action==='remove_place'?`Remove verified place ${p.place_name||p.place_id}`:p.boundary_geojson?`Set boundary (${p.buffer_m} m buffer) · ${p.boundary_source}`:`Clear boundary (${p.buffer_m} m buffer)`}
export function GeofenceEditor({site,user}:{site:string;user:User}){
 const [geojson,setGeojson]=useState(''),[bufferM,setBufferM]=useState(500),[source,setSource]=useState(''),[reason,setReason]=useState(''),[places,setPlaces]=useState<SensitivePlace[]>([]),[hasBoundary,setHasBoundary]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0),[loading,setLoading]=useState(true),[loadedSite,setLoadedSite]=useState<string|null>(null),[proposals,setProposals]=useState<GeofenceProposal[]>([]),[reviewReason,setReviewReason]=useState(''),[boundaryRevision,setBoundaryRevision]=useState<string|null>(null);
 const [pName,setPName]=useState(''),[pKind,setPKind]=useState('school'),[pLat,setPLat]=useState('22.1014'),[pLon,setPLon]=useState('85.3812'),[pSource,setPSource]=useState(''),[pReason,setPReason]=useState('');
 const boundaryOp=useRef<{body:string;key:string}|undefined>(undefined);
 const actionOp=useRef<PendingKey>(undefined);
 const boundaryDirty=useRef(false);
 const prevSite=useRef(site);
 const ready=!loading&&loadedSite===site;
 useEffect(()=>{
  const controller=new AbortController();
  const siteChanged=prevSite.current!==site;
  if(siteChanged){
   prevSite.current=site;
   boundaryDirty.current=false;boundaryOp.current=undefined;actionOp.current=undefined;
   setLoadedSite(null);setHasBoundary(false);setGeojson('');setBufferM(500);setSource('');setPlaces([]);setProposals([]);
  }
  setLoading(true);setError('');
  void api('/sites/'+site+'/geofence',{signal:controller.signal}).then(r=>{
   if(controller.signal.aborted)return;
   const d=r.data;
   if(siteChanged||!boundaryDirty.current){
    setGeojson(d.boundary_geojson?JSON.stringify(d.boundary_geojson,null,2):'');
    setBufferM(d.buffer_m??500);
    setSource(d.boundary_source||'');
    setBoundaryRevision(d.boundary_updated_at??null);
   }
   setHasBoundary(Boolean(d.has_boundary||d.boundary_geojson));
   setPlaces(d.sensitive_places||[]);
   setProposals(d.proposals||[]);
   setLoadedSite(site);
  }).catch(e=>{
   if(!controller.signal.aborted){
    if(siteChanged)setLoadedSite(null);
    setError(e.message);
   }
  }).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[site,tick]);
 async function saveBoundary(e:FormEvent){
  e.preventDefault();if(!ready||busy)return;setBusy(true);setError('');setMessage('');
  try{
   const parsed=geojson.trim()?JSON.parse(geojson):null;
   if(parsed!==null&&!isValidBoundaryGeoJson(parsed)){
    throw new Error('Boundary must be a valid GeoJSON Polygon, MultiPolygon, or Feature.');
   }
   const body={action:'set_boundary',expected_boundary_updated_at:boundaryRevision,boundary_geojson:parsed,buffer_m:bufferM,boundary_source:source.trim(),reason:reason.trim()},serialized=JSON.stringify(body);
   if(boundaryOp.current?.body!==serialized)boundaryOp.current={body:serialized,key:crypto.randomUUID()};
   await post('/sites/'+site+'/geofence/proposals',body,boundaryOp.current.key);
   boundaryOp.current=undefined;boundaryDirty.current=false;
   setMessage((parsed?'Boundary change proposed.':'Boundary removal proposed.')+' Another configuration owner must approve it before it takes effect.');setReason('');setTick(x=>x+1);
  }catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 async function seedDemo(){
  if(!ready||busy)return;setBusy(true);setError('');setMessage('');
  try{
   const path='/sites/'+site+'/geofence/seed-demo',body={reason:'Load labelled synthetic Joda-Barbil demo corridor'};
   await post(path,body,stableKey(actionOp,path,body));
   actionOp.current=undefined;boundaryDirty.current=false;
   setMessage('Synthetic Joda-Barbil demo corridor and sensitive places loaded.');setTick(x=>x+1);
  }catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 async function importOsm(){
  if(!ready||busy)return;setBusy(true);setError('');setMessage('');
  try{
   const path='/sites/'+site+'/sensitive-places/import-osm',body={reason:'Import nearby schools/clinics from OpenStreetMap Overpass'};
   const r=await post(path,body,stableKey(actionOp,path,body));
   actionOp.current=undefined;
   setMessage(`Imported ${r.data.imported} places from OpenStreetMap (marked unverified until reviewed).`);setTick(x=>x+1);
  }catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 async function addPlace(e:FormEvent){
  e.preventDefault();if(!ready||busy)return;setBusy(true);setError('');setMessage('');
  try{
   const path='/sites/'+site+'/sensitive-places',body={name:pName.trim(),kind:pKind,latitude:Number(pLat),longitude:Number(pLon),source:pSource.trim(),reason:pReason.trim()};
   await post(path,body,stableKey(actionOp,path,body));
   actionOp.current=undefined;
   setPName('');setPSource('');setPReason('');setMessage('Sensitive place added as unverified. Another configuration owner verifies it.');setTick(x=>x+1);
  }catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 async function run(action:()=>Promise<string>){
  if(!ready||busy)return;setBusy(true);setError('');setMessage('');
  try{setMessage(await action());setTick(x=>x+1)}
  catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 function removePlace(sp:SensitivePlace){
  void run(async()=>{
   if(!sp.verified){await api('/sites/'+site+'/sensitive-places/'+sp.id,{method:'DELETE'});return 'Sensitive place removed.'}
   const path='/sites/'+site+'/geofence/proposals',body={action:'remove_place',place_id:sp.id,reason:reviewReason.trim()};
   await post(path,body,stableKey(actionOp,path,body));actionOp.current=undefined;setReviewReason('');
   return 'Removal proposed. Another configuration owner must approve it.';
  });
 }
 function verifyPlace(sp:SensitivePlace){
  void run(async()=>{const path='/sites/'+site+'/sensitive-places/'+sp.id+'/verify',body={reason:reviewReason.trim()};await post(path,body,stableKey(actionOp,path,body));actionOp.current=undefined;setReviewReason('');return sp.name+' verified.'});
 }
 function decide(p:GeofenceProposal,decision:'approved'|'rejected'|'withdrawn'){
  void run(async()=>{const path='/sites/'+site+'/geofence/proposals/'+p.id+'/decision',body={decision,reason:reviewReason.trim()};await post(path,body,stableKey(actionOp,path,body));actionOp.current=undefined;setReviewReason('');return 'Geofence proposal '+decision+'.'});
 }
 const canWrite=can(user,'settings.write',site),canApprove=can(user,'settings.approve',site);
 const pending=proposals.filter(p=>p.status==='pending'||p.status==='superseded'),decided=proposals.filter(p=>p.status!=='pending'&&p.status!=='superseded');
 const reviewReady=ready&&!busy&&Boolean(reviewReason.trim())&&navigator.onLine;
 return <section className="panel"><h2>Site geofence &amp; sensitive places</h2><p>Boundary polygons enable soft geofence flagging (never rejects citizen reports). Sensitive places supply verifiable proximity context for inspection priority. Boundary changes, place verification and removal of verified places need a second configuration owner.</p>{loading&&<p role="status">Loading site geofence…</p>}{error&&<p className="notice error" role="alert">{error} <button type="button" className="button secondary" onClick={()=>{boundaryDirty.current=false;setTick(x=>x+1)}}>Refresh geofence</button></p>}{message&&<p className="notice" role="status">{message}</p>}{canWrite&&<>
  <div className="form-actions"><button type="button" className="button secondary" disabled={!ready||busy||!navigator.onLine||hasBoundary} onClick={()=>void seedDemo()}>Load Joda–Barbil demo corridor</button><button type="button" className="button secondary" disabled={!ready||busy||!navigator.onLine||!hasBoundary} onClick={()=>void importOsm()}>Import nearby from OpenStreetMap</button></div>
  <form className="access-form" onSubmit={saveBoundary}>
   <label>Site boundary GeoJSON<textarea rows={5} value={geojson} disabled={!ready||busy} placeholder='{"type":"MultiPolygon","coordinates":[[[[85.365,22.09],[85.395,22.09],[85.395,22.11],[85.365,22.11],[85.365,22.09]]]]}' onChange={e=>{boundaryDirty.current=true;setGeojson(e.target.value)}}/></label>
   <label>Buffer zone radius (meters)<input type="number" min={0} max={50000} required value={bufferM} disabled={!ready||busy} onChange={e=>{boundaryDirty.current=true;setBufferM(Number(e.target.value))}}/></label>
   <label>Boundary source provenance<input maxLength={500} value={source} disabled={!ready||busy} required={Boolean(geojson.trim())} onChange={e=>{boundaryDirty.current=true;setSource(e.target.value)}}/></label>
   <label>Boundary update reason<input maxLength={2000} required value={reason} disabled={!ready||busy} onChange={e=>setReason(e.target.value)}/></label>
   <button className="button" disabled={!ready||busy||!reason.trim()||!navigator.onLine}>Propose site boundary</button>
  </form>
  <h3>Add sensitive place</h3>
  <form className="access-form" onSubmit={addPlace}>
   <label>Place name<input required maxLength={200} value={pName} disabled={!ready||busy} onChange={e=>setPName(e.target.value)}/></label>
   <label>Place kind<select value={pKind} disabled={!ready||busy} onChange={e=>setPKind(e.target.value)}><option value="school">School</option><option value="clinic">Clinic</option><option value="hospital">Hospital</option><option value="anganwadi">Anganwadi</option><option value="settlement">Settlement</option><option value="water_source">Water source</option><option value="other">Other</option></select></label>
   <label>Place latitude<input type="number" step="any" min={-90} max={90} required value={pLat} disabled={!ready||busy} onChange={e=>setPLat(e.target.value)}/></label>
   <label>Place longitude<input type="number" step="any" min={-180} max={180} required value={pLon} disabled={!ready||busy} onChange={e=>setPLon(e.target.value)}/></label>
   <label>Place source<input required maxLength={500} value={pSource} disabled={!ready||busy} onChange={e=>setPSource(e.target.value)}/></label>
   <label>Sensitive-place reason<input required maxLength={2000} value={pReason} disabled={!ready||busy} onChange={e=>setPReason(e.target.value)}/></label>
   <button className="button secondary" disabled={!ready||busy||!pName.trim()||!pSource.trim()||!pReason.trim()||!navigator.onLine}>Add sensitive place</button>
  </form>
 </>}
  {(canWrite||canApprove)&&<>
   <h3>Geofence approvals</h3>
   <label>Geofence review reason<input maxLength={2000} value={reviewReason} disabled={!ready||busy} onChange={e=>setReviewReason(e.target.value)}/></label>
   <p className="small">Used to verify a place, request removal of a verified place, or approve, reject or withdraw a proposal.</p>
   {!pending.length&&<p>No pending geofence proposals.</p>}
   {pending.map(p=><article className="panel" key={p.id}><h4>{describeProposal(p)}</h4><p>{p.reason} · {new Date(p.created_at).toLocaleString('en-IN')}{p.status==='superseded'?' · Superseded by a later change':''}</p>
    {p.action==='set_boundary'&&(p.boundary_geojson?<details><summary>Proposed boundary GeoJSON</summary><pre className="small">{JSON.stringify(p.boundary_geojson,null,2)}</pre></details>:<p>This proposal removes the site boundary.</p>)}
    {p.actor_id===user.id?<><p>Another configuration owner must review your proposal.</p>{canWrite&&<button type="button" className="button secondary" disabled={!reviewReady} onClick={()=>decide(p,'withdrawn')}>Withdraw proposal</button>}</>:canApprove&&<>{p.status==='pending'&&<button type="button" className="button" disabled={!reviewReady} onClick={()=>decide(p,'approved')}>Approve proposal</button>}<button type="button" className="button secondary" disabled={!reviewReady} onClick={()=>decide(p,'rejected')}>Reject proposal</button></>}
   </article>)}
   {decided.length>0&&<details><summary>Geofence proposal history</summary>{decided.map(p=><p key={p.id}>{describeProposal(p)} · {p.status} · {p.decision_reason||p.reason}</p>)}</details>}
  </>}
  <h3>Registered sensitive places ({places.length})</h3>
  {ready&&!places.length&&<p>No sensitive places configured for this site.</p>}
  <div className="access-accounts">{places.map(sp=><article className="panel" key={sp.id}><h4>{sp.name}</h4><p>{sp.kind} · {sp.latitude.toFixed(5)}, {sp.longitude.toFixed(5)} · {sp.verified?'Verified'+(sp.verified_at?' '+new Date(sp.verified_at).toLocaleString('en-IN'):''):'Unverified'}</p><p className="small">{sp.source}</p>{canApprove&&!sp.verified&&sp.actor_id!==user.id&&<button type="button" className="button" disabled={!reviewReady} onClick={()=>verifyPlace(sp)}>Verify {sp.name}</button>}{canWrite&&(sp.verified?<button type="button" className="button secondary" disabled={!reviewReady||pending.some(p=>p.place_id===sp.id)} onClick={()=>removePlace(sp)}>Request removal</button>:<button type="button" className="button secondary" disabled={!ready||busy||!navigator.onLine} onClick={()=>removePlace(sp)}>Remove</button>)}</article>)}</div>
 </section>;
}

export function HardwarePartnerPanel({site}:{site:string}){
 const [data,setData]=useState<any>(null),[selected,setSelected]=useState(''),[reference,setReference]=useState(''),[active,setActive]=useState(true),[reason,setReason]=useState(''),[assignee,setAssignee]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');void api('/sites/'+site+'/hardware-partners',{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setData(r.data)}).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[site,tick]);
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{const candidate=data.candidates.find((c:any)=>c.id===selected);await post('/sites/'+site+'/hardware-partners',{user_id:selected,expected_version:candidate.version,amc_active:active,amc_reference:reference,reason});setMessage('AMC status recorded. Hardware permissions remain scoped to maintenance.');setTick(t=>t+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function assign(ticket:any){setBusy(true);setError('');try{await post('/sites/'+site+'/maintenance-tasks/'+ticket.id+'/assign',{assignee_id:assignee,expected_version:ticket.version,reason});setMessage('Maintenance ticket assigned. No pollution case permission was granted.');setTick(t=>t+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel"><h2>Hardware partners</h2><p>Only active site partners with an active AMC appear below. Maintenance tickets are separate from pollution cases.</p>{error&&<p role="alert" className="notice error">{error}</p>}{message&&<p role="status">{message}</p>}{!data?<p>Loading hardware partners…</p>:<><ul>{data.partners.map((p:any)=><li key={p.id}>{p.display_name} · {p.amc_reference}</li>)}</ul>{!data.partners.length&&<p>No active AMC partners at this site.</p>}<details><summary>Manage AMC status</summary><form className="access-form" onSubmit={save}><label>Hardware partner account<select required value={selected} onChange={e=>{setSelected(e.target.value);const c=data.candidates.find((c:any)=>c.id===e.target.value);setReference(c?.amc_reference||'');setActive(c?.amc_active??true)}}><option value="">Choose an existing hardware partner</option>{data.candidates.map((c:any)=><option key={c.id} value={c.id}>{c.display_name} · {c.identifier}</option>)}</select></label><label><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active AMC</label><label>AMC reference<input required={active} maxLength={200} value={reference} onChange={e=>setReference(e.target.value)}/></label><label>Hardware administration reason<textarea minLength={5} required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="button" disabled={busy||!selected}>Save AMC status</button></form></details><h3>Open sensor maintenance tickets</h3><label>Assign to active AMC partner<select value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Choose a partner</option>{data.partners.map((p:any)=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>{!data.tasks.length&&<p>No open maintenance tickets.</p>}{data.tasks.map((t:any)=><article key={t.id}><p>{t.name} · {t.status} · {t.assignee_id?'Assigned':'Unassigned'} · {t.id.slice(0,8)}</p><button className="button secondary" disabled={busy||!assignee||reason.trim().length<5} onClick={()=>void assign(t)}>Assign maintenance ticket {t.id.slice(0,8)}</button></article>)}</>}</section>;
}
