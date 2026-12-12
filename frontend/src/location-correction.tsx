import {useCallback,useEffect,useRef,useState} from 'react';
import {api,post,ApiError} from './api';
import {useUnsavedWork} from './workspace';
type Correction={id:string;case_version:number;longitude:number;latitude:number;accuracy_m:number|null;reason:string;created_at:string};
export function LocationCorrections({caseId,version,onChanged}:{caseId:string;version:number;onChanged:(signal?:AbortSignal)=>Promise<boolean>}){
 const [history,setHistory]=useState<Correction[]>([]),[form,setForm]=useState({longitude:'',latitude:'',accuracy:'',reason:''}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[open,setOpen]=useState(false),[conflict,setConflict]=useState(false);
 const alive=useRef(true),refresh=useRef(new AbortController());
 useEffect(()=>{alive.current=true;refresh.current=new AbortController();return()=>{alive.current=false;refresh.current.abort()}},[]);
 const dirty=useRef(false);dirty.current=busy||Object.values(form).some(value=>value.trim()!=='');useUnsavedWork(dirty);
 const intent=useRef<{key:string;body:unknown}|null>(null);
 const historySequence=useRef(0);
 const loadHistory=useCallback(async()=>{
  const sequence=++historySequence.current;
  try{const result=await api('/cases/'+caseId+'/location-corrections',{signal:refresh.current.signal});if(alive.current&&sequence===historySequence.current)setHistory(result.data)}
  catch(e){if(alive.current&&sequence===historySequence.current)setError((e as Error).message)}
 },[caseId]);
 useEffect(()=>{if(!open)return;void loadHistory();return()=>{historySequence.current++}},[version,open,loadHistory]);
 function edit(key:keyof typeof form,value:string){if(!conflict)setError('');intent.current=null;setSaved(false);setForm(old=>({...old,[key]:value}))}
 async function refreshCase(){
  setBusy(true);
  try{const refreshed=await onChanged(refresh.current.signal);if(alive.current&&refreshed){setConflict(false);setError('')}}
  catch(e){if(alive.current)setError((e as Error).message)}
  finally{if(alive.current)setBusy(false)}
 }
 async function submit(){
  if(busy)return;setBusy(true);setError('');setSaved(false);
  try{
   if(!intent.current)intent.current={key:crypto.randomUUID(),body:{expected_version:version,longitude:Number(form.longitude),latitude:Number(form.latitude),accuracy_m:form.accuracy===''?null:Number(form.accuracy),reason:form.reason}};
   await post('/cases/'+caseId+'/location-correction',intent.current.body,intent.current.key);
   if(!alive.current)return;
   intent.current=null;dirty.current=false;setForm({longitude:'',latitude:'',accuracy:'',reason:''});setSaved(true);
   await onChanged(refresh.current.signal);
   if(!alive.current)return;
   await loadHistory();
  }catch(e){if(e instanceof ApiError&&e.status===409){intent.current=null;setConflict(true)}if(alive.current)setError((e as Error).message)}finally{if(alive.current)setBusy(false)}
 }
 return <details className="panel" onToggle={event=>setOpen(event.currentTarget.open)}><summary>Audited location correction</summary><p>Keep the original reported position and accuracy. A correction records a separate reviewer explanation and is used by maps and related-observation tools. It does not change the original evidence or establish a violation.</p>{saved&&<p role="status">Correction recorded. The original report is unchanged.</p>}{error&&<p role="alert">{error}{conflict&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void refreshCase()}>Refresh case version</button>}</p>}<form className="access-form" onSubmit={e=>{e.preventDefault();void submit()}}><label>Corrected longitude<input type="number" step="any" min="-180" max="180" required disabled={busy} value={form.longitude} onChange={e=>edit('longitude',e.target.value)}/></label><label>Corrected latitude<input type="number" step="any" min="-90" max="90" required disabled={busy} value={form.latitude} onChange={e=>edit('latitude',e.target.value)}/></label><label>Correction accuracy in metres (leave blank if unknown)<input type="number" step="any" min="0" max="100000" disabled={busy} value={form.accuracy} onChange={e=>edit('accuracy',e.target.value)}/></label><label>Reason and location source<textarea required maxLength={2000} disabled={busy} value={form.reason} onChange={e=>edit('reason',e.target.value)}/></label><button className="button" disabled={busy||!form.reason.trim()}>{busy?'Recording correction…':'Record location correction'}</button></form>{history.length>0&&<section><h3>Correction history</h3><p>Newest first; the original reported coordinates remain above.</p>{history.map(item=><article key={item.id}><p>{item.latitude.toFixed(5)}, {item.longitude.toFixed(5)} · {item.accuracy_m===null?'Accuracy unknown':'±'+item.accuracy_m+' m'} · case version {item.case_version}</p><p>{item.reason}</p><p>{new Date(item.created_at).toLocaleString()}</p></article>)}</section>}</details>
}
