import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {api,post,ApiError,getLiveTelemetry,type User} from './api';import {sitesFor} from './permissions';
import {polygonsForSvg} from './geofence';
// Local calendar dates (and the browser time zone sent with them) so IST users do not default to yesterday's UTC date.
const localTimezone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const today=()=>{
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
function ErrorNotice({error}:{error:string}){return error?<p className="notice error" role="alert">{error}</p>:null}

export function LiveCorridorSensors({siteId,onEvent}:{siteId:string;onEvent?:()=>void}){
  const [state,setState]=useState<{site:string;data:any}|null>(null),[error,setError]=useState('');
  const callback=useRef(onEvent);callback.current=onEvent;
  useEffect(()=>{setError('');if(!siteId)return;const controller=new AbortController();let busy=false;let eventIds='';let initialized=false;
    const load=async()=>{if(busy)return;busy=true;try{const data=await getLiveTelemetry(siteId,controller.signal);if(controller.signal.aborted)return;setState({site:siteId,data});setError('');const ids=data.sensors.map((s:any)=>(s.case_id||'')+':'+s.status).join('|');if(initialized&&ids!==eventIds)callback.current?.();eventIds=ids;initialized=true}catch(e){if(!controller.signal.aborted)setError((e as Error).message)}finally{busy=false}};
    void load();const timer=setInterval(()=>void load(),5000);return()=>{controller.abort();clearInterval(timer)}},[siteId]);
  const data=state?.site===siteId?state.data:null;
  return <section className="panel live-sensors" aria-label="Live Corridor Sensors"><h2>Live Corridor Sensors</h2><p>Green: OK · Red: Dust Spike · Yellow: Needs Cleaning. Model baseline and virtual devices are labeled; concentrations are µg/m³.</p><ErrorNotice error={error}/>{error&&<p>Connection lost; displayed readings may be stale.</p>}{!data&&!error&&<p>Loading sensor status…</p>}{data&&<><div className="sensor-strip">{data.sensors.map((s:any)=><article className={'sensor-card '+(s.stale?'stale':s.status||'stale')} key={s.device_id}><strong>{s.name}</strong><span>{s.stale?'Stale / offline':s.status==='fouled_sensor'?'Needs Cleaning':s.status==='dust_spike'?'Dust Spike':s.status==='ok'?'OK':'Awaiting reading'}</span><small>{s.source==='virtual_open_meteo'?'Virtual · Open-Meteo + simulated variation':'Physical device feed'}</small><p>PM10 {s.pm10??'—'} · PM2.5 {s.pm25??'—'}</p><small>Sample {s.recorded_at||'not received'}{s.simulated_event?' · SIMULATED '+s.simulated_event:''}</small>{s.case_id&&<a href={'/console/cases/'+s.case_id}>Latest case · alert {s.alert_status}</a>}{s.task_id&&<small>Maintenance assigned</small>}{s.status==='fouled_sensor'&&!s.task_id&&<small>Needs a hardware partner assignment</small>}</article>)}</div>{!data.sensors.length&&<p>No active sensors enrolled at this site.</p>}<p>{data.notice}</p>{data.baseline.available?<p>Regional baseline — {data.baseline.locations.map((p:any)=>`${p.name}: PM10 ${p.current.pm10}, PM2.5 ${p.current.pm2_5} (${p.current.time} UTC)`).join(' · ')} · <a href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo / CAMS</a></p>:<p>Open-Meteo baseline unavailable.</p>}</>}</section>;
}

export function MaintenanceTask({task,onChanged}:{task:any;onChanged:()=>void}){
  const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const key=useRef(crypto.randomUUID());
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await post('/tasks/'+task.id+'/maintenance',{expected_version:task.version,note},key.current);setNote('');key.current=crypto.randomUUID();onChanged()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <section className="panel"><h1>Sensor maintenance</h1><p>{task.landmark_text}</p><p>{task.instructions}</p><p>Status: {task.status} · due {task.due_at}</p><p>Record the cleaning or inspection performed. Fresh readings must verify recovery; this does not close a pollution case. Online connection required.</p><ErrorNotice error={error}/>{task.allowed_actions?.includes('maintenance')&&<form onSubmit={submit}><label>Maintenance notes<textarea value={note} onChange={e=>{setNote(e.target.value);key.current=crypto.randomUUID()}} required minLength={5} maxLength={2000}/></label><button className="button" disabled={busy||!navigator.onLine}>{busy?'Recording…':'Record maintenance'}</button></form>}<a href="/app/tasks">Back to assigned tasks</a></section>;
}
type PriorityInputs = {
  verified_distance_m?: number | null;
  sensitive_place_source?: string | null;
  corroboration?: number | null;
  corroboration_source?: string | null;
  override_band?: string | null;
};

export function Exports({user}:{user:User}){
  const sites=sitesFor(user,'export.create'),[site,setSite]=useState(sites[0]?.site_id||''),[from,setFrom]=useState(today()),[to,setTo]=useState(today()),[state,setState]=useState(''),[items,setItems]=useState<any[]>([]),[snapshot,setSnapshot]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
  const activeSite=sites.some(s=>s.site_id===site)?site:(sites[0]?.site_id??'');
  const op=useRef<{body:string;key:string}|null>(null);
  const siteRef=useRef(activeSite);siteRef.current=activeSite;
  const mountedRef=useRef(true);
  const detailAbortRef = useRef<AbortController | null>(null);
  const printAbortRef = useRef<AbortController | null>(null);
  const printRafIdsRef = useRef<number[]>([]);
  const opSeqRef=useRef(0);

  function cancelPendingPrint(){
    for(const id of printRafIdsRef.current)cancelAnimationFrame(id);
    printRafIdsRef.current=[];
    document.body.classList.remove('is-printing-summary');
  }

  useEffect(() => {
    mountedRef.current = true;
    const onAfterPrint = () => {
      document.body.classList.remove('is-printing-summary');
    };
    window.addEventListener('afterprint', onAfterPrint);

    return () => {
      mountedRef.current = false;
      window.removeEventListener('afterprint', onAfterPrint);
      detailAbortRef.current?.abort();
      printAbortRef.current?.abort();
      cancelPendingPrint();
    };
  }, []);

  useEffect(()=>{if(site!==activeSite)setSite(activeSite)},[site,activeSite]);

  useEffect(()=>{
    printAbortRef.current?.abort();
    printAbortRef.current = null;
    cancelPendingPrint();
    detailAbortRef.current?.abort();
    detailAbortRef.current=null;
    op.current=null;
    opSeqRef.current+=1;
    setBusy(false);
    setItems([]);
    setSnapshot(null);
    setError('');
  },[activeSite]);

  useEffect(()=>{
    if(!activeSite)return;
    const abort=new AbortController();
    void api('/exports?site_id='+activeSite,{signal:abort.signal})
      .then(r=>{if(!abort.signal.aborted)setItems(r.data)})
      .catch(e=>{if(!abort.signal.aborted)setError(e.message)});
    return()=>abort.abort();
  },[activeSite,tick]);

  function startDetailRequest(){
    printAbortRef.current?.abort();
    printAbortRef.current=null;
    cancelPendingPrint();
    detailAbortRef.current?.abort();
    const controller=new AbortController();
    detailAbortRef.current=controller;
    return controller;
  }

  async function create(e:FormEvent){
    e.preventDefault();
    const targetSite=activeSite;
    if(!targetSite)return;
    const opSeq=++opSeqRef.current;
    const controller=startDetailRequest();
    setBusy(true);setError('');
    const body={site_id:targetSite,received_from:from,received_to:to,states:state?[state]:[],format:'csv',tz:localTimezone()},serialized=JSON.stringify(body);
    if(op.current?.body!==serialized)op.current={body:serialized,key:crypto.randomUUID()};
    try{
      const r=await post('/exports',body,op.current.key);
      if(controller.signal.aborted||siteRef.current!==targetSite||!mountedRef.current)return;
      op.current=null;
      setTick(x=>x+1);
      const detail=(await api('/exports/'+r.data.id,{signal:controller.signal})).data;
      if(!controller.signal.aborted&&siteRef.current===targetSite&&mountedRef.current){
        setSnapshot(detail);
      }
    }catch(err){
      if(!controller.signal.aborted&&siteRef.current===targetSite&&mountedRef.current){
        setError((err as Error).message);
      }
    }finally{
      if(mountedRef.current&&opSeqRef.current===opSeq)setBusy(false);
    }
  }

  async function download(id:string){
    const targetSite=activeSite;
    if(!targetSite)return;
    const opSeq=++opSeqRef.current;
    const controller=startDetailRequest();
    setBusy(true);setError('');
    try{
      const r=(await api('/exports/'+id,{signal:controller.signal})).data;
      if(controller.signal.aborted||siteRef.current!==targetSite||!mountedRef.current)return;
      setSnapshot(r);
      const url=URL.createObjectURL(new Blob(['\ufeff',r.content],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='shield-evidence-'+id+'.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(err){
      if(!controller.signal.aborted&&siteRef.current===targetSite&&mountedRef.current){
        setError((err as Error).message);
      }
    }finally{
      if(mountedRef.current&&opSeqRef.current===opSeq)setBusy(false);
    }
  }

  async function printSummary() {
    if (!snapshot || !activeSite || busy) return;

    const targetSite = activeSite;
    const snapshotId = snapshot.id;
    const opSeq = opSeqRef.current;

    printAbortRef.current?.abort();
    cancelPendingPrint();

    const controller = new AbortController();
    printAbortRef.current = controller;

    setError('');

    try {
      const fresh = (
        await api('/exports/' + snapshotId, {
          signal: controller.signal
        })
      ).data;

      if (
        controller.signal.aborted ||
        printAbortRef.current !== controller ||
        opSeqRef.current !== opSeq ||
        siteRef.current !== targetSite ||
        !mountedRef.current ||
        fresh.id !== snapshotId
      ) return;

      setSnapshot(fresh);

      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          printRafIdsRef.current = [];
          if (
            !controller.signal.aborted &&
            printAbortRef.current === controller &&
            opSeqRef.current === opSeq &&
            mountedRef.current &&
            siteRef.current === targetSite
          ) {
            document.body.classList.add('is-printing-summary');
            try {
              window.print();
            } finally {
              document.body.classList.remove('is-printing-summary');
            }
          }
        });
        printRafIdsRef.current = [raf2];
      });
      printRafIdsRef.current = [raf1];
    } catch (err) {
      if (
        !controller.signal.aborted &&
        printAbortRef.current === controller &&
        opSeqRef.current === opSeq &&
        siteRef.current === targetSite &&
        mountedRef.current
      ) {
        setSnapshot(null);
        setError((err as Error).message);
      }
    }
  }

  return <><h1>Private evidence exports</h1><p>Separate site grant required. Your snapshots expire after 15 minutes; each download checks your current access. Reporter identity fields are excluded. Files already downloaded follow your organization's device policy.</p><ErrorNotice error={error}/><form className="panel access-form" onSubmit={create}><label>Export site<select value={activeSite} onChange={e=>setSite(e.target.value)}>{sites.map(s=><option key={s.site_id} value={s.site_id}>{s.site_name}</option>)}</select></label><label>Received from<input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Received to<input type="date" required value={to} onChange={e=>setTo(e.target.value)}/></label><label>Case state<select value={state} onChange={e=>setState(e.target.value)}><option value="">All permitted states</option>{['received','under_review','assigned','inspected','mitigation_pending','closure_review','closed','unsupported'].map(s=><option key={s}>{s}</option>)}</select></label><button className="button" disabled={busy||!activeSite||!navigator.onLine}>Generate private export</button></form><h2>My export history</h2>{items.length===0&&<p>No exports at this site.</p>}{items.map(x=><article className="panel" key={x.id}><p>{x.created_at} · {x.state} · expires {x.expires_at}</p><button className="button secondary" disabled={busy||x.state!=='ready'} onClick={()=>void download(x.id)}>Download CSV {x.id.slice(0,8)}</button></article>)}{snapshot&&<section className="export-summary panel"><h2>Evidence summary</h2><p>Snapshot {snapshot.id} · generated {snapshot.created_at}</p><p>{snapshot.limitations}</p><button className="button no-print" disabled={busy} onClick={()=>void printSummary()}>Print case summary</button>{snapshot.cases.length===0&&<p>No matching cases.</p>}{snapshot.cases.map((c:any)=><article key={c.case_id}><h3>Case {c.case_id}</h3><p>{c.status} · {c.category} · {c.landmark_text}</p><p>Observed {c.observed_at}; received {c.received_at}</p><p>{c.description}</p><p>Outcome: {c.disposition||'Not recorded'}</p><h4>Timeline</h4><ol>{c.timeline.map((x:any)=><li key={x.version}>{x.occurred_at} · {x.event_type} · revision {x.version}</li>)}</ol><h4>Recorded field work</h4>{c.results.map((r:any,i:number)=><p key={i}>{r.kind} · {r.finding||r.action_type} · {r.visited_at||r.occurred_at||r.created_at} · {r.note}</p>)}</article>)}</section>}</>;
}
const GEOFENCE_COLORS: Record<string, string> = {
  inside_site: '#006B64',
  buffer_zone: '#B45309',
  outside_site: '#9A3412',
  unconfigured: '#334155',
};
const GEOFENCE_LABELS: Record<string, string> = {
  inside_site: 'Inside corridor',
  buffer_zone: 'Buffer zone',
  outside_site: 'Outside corridor',
  unconfigured: 'No boundary configured',
};

function escHtml(s: string) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function defaultNavigate(path: string){
  if(path===location.pathname)return;
  history.pushState({},'',path);
  dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0,0);
}

function CaseLink({to, onNavigate, children}:{to:string; onNavigate?:(path:string)=>void; children:React.ReactNode}){
  return (
    <a
      href={to}
      onClick={(e)=>{
        if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
          e.preventDefault();
          (onNavigate||defaultNavigate)(to);
        }
      }}
    >
      {children}
    </a>
  );
}

function LeafletObservationView({data, points, onNavigate}:{data:any; points:any[]; onNavigate?:(path:string)=>void}){
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [tileFallback, setTileFallback] = useState(false);
  const navRef = useRef(onNavigate);
  navRef.current = onNavigate;

  useEffect(() => {
    setTileFallback(false);
  }, [data]);

  useEffect(() => {
    if (tileFallback) return;
    const el = hostRef.current;
    if (!el) return;
    if (!navigator.onLine) {
      setTileFallback(true);
      return;
    }
    const map = L.map(el, {zoomControl: true, attributionControl: true}).setView([22.10, 85.38], 12);
    let loadedAny = false;
    let errorCount = 0;
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });
    tiles.on('tileload', () => { loadedAny = true; });
    tiles.on('tileerror', () => {
      errorCount += 1;
      if (!loadedAny && errorCount >= 3) setTileFallback(true);
    });
    tiles.addTo(map);

    const bounds: L.LatLngExpression[] = [];
    if (data.boundary_geojson) {
      const boundaryLayer = L.geoJSON(data.boundary_geojson, {
        style: {color: '#006B64', weight: 2.5, fillColor: '#006B64', fillOpacity: 0.12},
      }).addTo(map);
      if (data.boundary_source) {
        boundaryLayer.bindPopup(`<strong>Site corridor</strong><br/>Buffer: ${data.buffer_m ?? 500}m<br/>${escHtml(data.boundary_source)}`);
      }
      const b = boundaryLayer.getBounds();
      if (b.isValid()) {
        bounds.push(b.getSouthWest(), b.getNorthEast());
      }
    }

    for (const sp of data.sensitive_places || []) {
      const lat = Number(sp.latitude), lon = Number(sp.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      bounds.push([lat, lon]);
      L.circleMarker([lat, lon], {
        radius: 7,
        color: '#7C2D12',
        weight: 2,
        fillColor: sp.verified ? '#F59E0B' : '#FED7AA',
        fillOpacity: 0.9,
      })
        .bindPopup(
          `<strong>${escHtml(sp.name)}</strong> (${escHtml(sp.kind)})<br/>` +
          `${sp.verified ? 'Verified' : 'Unverified'} · ${escHtml(sp.source)}`,
        )
        .addTo(map);
    }

    for (const p of points) {
      const lat = Number(p.latitude), lon = Number(p.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      bounds.push([lat, lon]);
      const col = GEOFENCE_COLORS[p.geofence_status] || '#006B64';
      const radius = Math.max(1600, Number(p.uncertainty_m) || 1600);
      L.circle([lat, lon], {
        radius,
        color: col,
        weight: 1.5,
        fillColor: col,
        fillOpacity: 0.18,
      })
        .bindPopup(
          `<strong><a href="/console/cases/${encodeURIComponent(p.id)}">${escHtml(p.landmark_text || 'Reported location')}</a></strong><br/>` +
          `Status: ${escHtml(p.status)} · ${escHtml(GEOFENCE_LABELS[p.geofence_status] || p.geofence_status || '')}<br/>` +
          `Uncertainty: &ge; ${Math.round(radius)} m (no home pin)` +
          (p.nearest_sensitive_m != null ? `<br/>Nearest sensitive place: ${Math.round(p.nearest_sensitive_m)} m` : ''),
        )
        .addTo(map);
    }

    for (const reading of data.telemetry || []) {
      const p = reading.payload;
      bounds.push([p.latitude, p.longitude]);
      L.circleMarker([p.latitude, p.longitude], {radius: 9, color: reading.high ? '#B42318' : '#006B64', fillOpacity: 0.9})
        .bindPopup(`<strong>Virtual road ${escHtml(p.road_id)}</strong><br/>PM10 ${escHtml(p.pm10)} · PM2.5 ${escHtml(p.pm2_5)} µg/m³<br/>Open-Meteo CAMS + simulated offset<br/>Source ${escHtml(p.source_time)}${p.simulated_spike ? '<br/>SIMULATED truck spike +250' : ''}`)
        .addTo(map);
    }
    if (bounds.length) {
      const lb = L.latLngBounds(bounds);
      if (lb.isValid()) map.fitBounds(lb, {padding: [28, 28], maxZoom: 14});
    }

    const onPopupClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest('a[href^="/console/cases/"]') as HTMLAnchorElement | null;
      if (target && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        (navRef.current || defaultNavigate)(target.getAttribute('href')!);
      }
    };
    el.addEventListener('click', onPopupClick);
    return () => { el.removeEventListener('click', onPopupClick); map.remove(); };
  }, [data, points, tileFallback]);

  if (tileFallback) {
    return (
      <>
        <p className="notice">OpenStreetMap tiles are unavailable right now; showing vector boundary and fuzzed cluster view.</p>
        <SvgObservationView data={data} points={points} onNavigate={onNavigate} />
      </>
    );
  }

  return <div ref={hostRef} className="leaflet-map" role="region" aria-label="Interactive observation map with OpenStreetMap base layer" />;
}

function SvgObservationView({data, points, onNavigate}:{data:any; points:any[]; onNavigate?:(path:string)=>void}){
  const polygons = polygonsForSvg(data.boundary_geojson);
  const places = data.sensitive_places || [];
  const allCoords: [number, number][] = [
    ...points.map((p:any)=>[Number(p.longitude), Number(p.latitude)] as [number, number]),
    ...places.map((sp:any)=>[Number(sp.longitude), Number(sp.latitude)] as [number, number]),
    ...(data.telemetry||[]).map((r:any)=>[r.payload.longitude,r.payload.latitude] as [number,number]),
    ...polygons.flat(2).map((c:number[])=>[Number(c[0]), Number(c[1])] as [number, number]),
  ].filter(([x,y])=>Number.isFinite(x)&&Number.isFinite(y));
  const xs = allCoords.length ? allCoords.map(c=>c[0]) : [85.36, 85.40];
  const ys = allCoords.length ? allCoords.map(c=>c[1]) : [22.08, 22.12];
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const dx = Math.max(.02, Math.max(...xs) - minX), dy = Math.max(.02, Math.max(...ys) - minY);
  const px = (lon:number) => 40 + (lon - minX) / dx * 560;
  const py = (lat:number) => 315 - (lat - minY) / dy * 265;
  return (
    <svg className="observation-map" viewBox="0 0 640 360" role="img" aria-label="Approximate longitude and latitude observation map">
      <rect x="1" y="1" width="638" height="358" fill="#F4F7F8" stroke="#52616B"/>
      <text x="20" y="22" fontSize="13" fill="#142B3B">North ↑ · vector boundary &amp; ≥1.6 km uncertainty view</text>
      {polygons.map((poly, idx) => {
        const d = poly
          .map((ring) => ring.length ? 'M' + ring.map(c => `${px(c[0]).toFixed(1)},${py(c[1]).toFixed(1)}`).join(' L') + ' Z' : '')
          .filter(Boolean)
          .join(' ');
        return d ? <path key={idx} className="geofence-polygon" d={d} fill="#006B64" fillOpacity="0.12" fillRule="evenodd" stroke="#006B64" strokeWidth="2"/> : null;
      })}
      {places.map((sp:any)=>(
        <g key={sp.id}>
          <circle cx={px(Number(sp.longitude))} cy={py(Number(sp.latitude))} r="6" fill={sp.verified ? '#F59E0B' : '#FED7AA'} stroke="#7C2D12" strokeWidth="1.5"/>
          <title>{sp.name} ({sp.kind}) · {sp.verified ? 'Verified' : 'Unverified'}</title>
        </g>
      ))}
      {points.map((p:any,i:number)=>(
        <a
          href={'/console/cases/'+p.id}
          key={p.id}
          onClick={(e)=>{
            if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
              e.preventDefault();
              (onNavigate||defaultNavigate)('/console/cases/'+p.id);
            }
          }}
        >
          <circle cx={px(Number(p.longitude))} cy={py(Number(p.latitude))} r="14" fill={GEOFENCE_COLORS[p.geofence_status] || '#006B64'} fillOpacity="0.82"/>
          <text x={px(Number(p.longitude))} y={py(Number(p.latitude))+4} textAnchor="middle" fill="white" fontSize="12">{i+1}</text>
          <title>Observation {i+1}; {GEOFENCE_LABELS[p.geofence_status] || ''}; uncertainty ≥ {p.uncertainty_m} meters</title>
        </a>
      ))}
      {(data.telemetry||[]).map((r:any)=><g key={r.payload.road_id}><circle cx={px(r.payload.longitude)} cy={py(r.payload.latitude)} r="8" fill={r.high?'#B42318':'#006B64'}/><title>Virtual {r.payload.road_id}: PM10 {r.payload.pm10}; PM2.5 {r.payload.pm2_5} µg/m³{r.payload.simulated_spike?' · SIMULATED spike':''}</title></g>)}
    </svg>
  );
}

export function ObservationMap({user, onNavigate}:{user:User; onNavigate?:(path:string)=>void}){
  const sites=sitesFor(user,'case.review').filter(s=>s.features?.observation_map),[site,setSite]=useState(sites[0]?.site_id||''),[from,setFrom]=useState(today()),[to,setTo]=useState(today()),[geoFilter,setGeoFilter]=useState(''),[vectorOnly,setVectorOnly]=useState(false),[mapState,setMapState]=useState<{key:string;data:any}>({key:'',data:null}),[error,setError]=useState(''),[tick,setTick]=useState(0);
  const activeSite=sites.some(s=>s.site_id===site)?site:(sites[0]?.site_id??'');
  const filterKey=`${activeSite}|${from}|${to}|${tick}`;
  useEffect(()=>{if(site!==activeSite)setSite(activeSite)},[site,activeSite]);
  useEffect(()=>{setMapState({key:'',data:null});setError('');if(!activeSite)return;const controller=new AbortController();const reqKey=`${activeSite}|${from}|${to}|${tick}`;let pending=false;const load=async()=>{if(pending)return;pending=true;try{const r=await api('/sites/'+activeSite+'/map?'+new URLSearchParams({received_from:from,received_to:to,tz:localTimezone()}),{signal:controller.signal});if(!controller.signal.aborted){setMapState({key:reqKey,data:r.data});setError('')}}catch(e){if(!controller.signal.aborted)setError((e as Error).message)}finally{pending=false}};void load();const timer=setInterval(()=>void load(),10000);return()=>{controller.abort();clearInterval(timer)}},[activeSite,from,to,tick]);
  const activeData=mapState.key===filterKey?mapState.data:null;
  const allPoints=useMemo(()=>activeData?.points||[],[activeData]);
  const points=useMemo(()=>geoFilter?allPoints.filter((p:any)=>p.geofence_status===geoFilter):allPoints,[allPoints,geoFilter]);
  const summary=activeData?.geofence_summary||{};
  return <>
    <h1>Observation map</h1>
    <LiveCorridorSensors siteId={activeSite}/>
    <p>Reported observations; not a measured pollution surface</p>
    <div className="panel access-form">
      <label>Map site<select value={activeSite} onChange={e=>setSite(e.target.value)}>{sites.map(s=><option value={s.site_id} key={s.site_id}>{s.site_name}</option>)}</select></label>
      <label>Map received from<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Map received to<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label>Geofence filter<select value={geoFilter} onChange={e=>setGeoFilter(e.target.value)}><option value="">All locations</option><option value="inside_site">Inside site corridor</option><option value="buffer_zone">Buffer zone</option><option value="outside_site">Outside corridor</option><option value="unconfigured">No boundary configured</option></select></label>
      <div className="form-actions">
        <button className="button secondary" disabled={!activeSite} onClick={()=>setTick(x=>x+1)}>Refresh map</button>
        <button className="button secondary" type="button" onClick={()=>setVectorOnly(x=>!x)}>{vectorOnly?'Use OpenStreetMap tiles':'Use offline vector view'}</button>
      </div>
    </div>
    <ErrorNotice error={error}/>
    {activeData&&<>
      <p>Last refreshed {activeData.as_of}. {activeData.location_notice}</p>
      {!!activeData.telemetry?.length&&<section className="panel"><h2>Joda–Barbil virtual road feed</h2><p>Open-Meteo / CAMS model estimates + simulated road offsets. No physical sensors. Values are µg/m³, not an AQI index. Refreshes every 10 seconds. Latest feed is independent of report date/geofence filters.</p><ul>{activeData.telemetry.map((r:any)=><li key={r.payload.road_id}><strong>{r.payload.road_id}</strong>: PM10 {r.payload.pm10} · PM2.5 {r.payload.pm2_5}{r.payload.simulated_spike?' · SIMULATED truck spike +250':''} · {r.high?'High inspection priority (demo)':'Below demo trigger'} · source {r.payload.source_time} · received {r.received_at}{Date.now()-Date.parse(r.received_at)>180000?' · STALE feed':''}{Date.now()-Date.parse(r.payload.source_time)>6*3600000?' · STALE model source':''}{r.case_id&&<> · <a href={'/console/cases/'+r.case_id}>Latest trigger case</a> · Telegram: {r.alert_status}</>}</li>)}</ul></section>}
      <div className="geofence-bar">
        <span className="tag">Corridor: {activeData.boundary_geojson?`Configured (${activeData.buffer_m}m buffer)`:'Not configured'}</span>
        <span className="tag">Sensitive places: {(activeData.sensitive_places||[]).length}</span>
        <span className="tag complete">Inside: {summary.inside_site||0}</span>
        <span className="tag">Buffer: {summary.buffer_zone||0}</span>
        <span className="tag attention">Outside: {summary.outside_site||0}</span>
      </div>
      {!points.length&&!activeData.boundary_geojson&&!(activeData.sensitive_places||[]).length&&!activeData.telemetry?.length
        ?<p>No reports in this view.</p>
        :<>
          {vectorOnly?<SvgObservationView data={activeData} points={points} onNavigate={onNavigate}/>:<LeafletObservationView data={activeData} points={points} onNavigate={onNavigate}/>}
          {!points.length?<p>No reports in this view.</p>:<ol>{points.map((p:any)=><li key={p.id}><CaseLink to={'/console/cases/'+p.id} onNavigate={onNavigate}>{p.landmark_text||'Reported location'} · {p.status}</CaseLink> · {GEOFENCE_LABELS[p.geofence_status]||p.geofence_status} · {p.observed_at} · rounded {p.latitude}, {p.longitude} · uncertainty ≥ {p.uncertainty_m}m{p.nearest_sensitive_m!=null?` · nearest sensitive ${Math.round(p.nearest_sensitive_m)}m`:''}{p.correction_id?' · Reviewer-corrected location':''}</li>)}</ol>}
        </>
      }
    </>}
  </>;
}

export function ReviewExtensions({user,caseData,onChanged,onNavigate}:{user:User;caseData:any;onChanged:()=>void;onNavigate?:(path:string)=>void}){
  const features=user.memberships.find(m=>m.site_id===caseData.site_id&&m.features)?.features||{};
  const [priority,setPriority]=useState<any>(null);
  const [priorityVersion,setPriorityVersion]=useState<number|null>(null);
  const [related,setRelated]=useState<any>(null);
  const [visual,setVisual]=useState<any>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [priorityReason,setPriorityReason]=useState('');
  const [priorityConflict, setPriorityConflict] = useState(false);
  const [priorityDirty, setPriorityDirty] = useState(false);
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  const [linkReason,setLinkReason]=useState('');
  const [distance,setDistance]=useState('');
  const [distanceRechecked,setDistanceRechecked]=useState(false);
  const distanceRevisionRef=useRef<string|null>(null);
  useEffect(()=>setDistanceRechecked(false),[caseData.id,priority?.location_correction_id]);
  function currentPriorityInputs(data:any):PriorityInputs|undefined{
    const inputs=data?.history?.[0]?.inputs;
    return data?.verified_distance_stale?{...inputs,verified_distance_m:null,sensitive_place_source:''}:inputs;
  }
  const [source,setSource]=useState('');
  const [corroboration,setCorroboration]=useState('');
  const [corroborationSource,setCorroborationSource]=useState('');
  const [override,setOverride]=useState('');
  const op=useRef<{body:string;key:string}|null>(null);
  const caseIdRef=useRef(caseData.id);caseIdRef.current=caseData.id;
  const mountedRef=useRef(true);
  const opSeqRef=useRef(0);
  const priorityDirtyRef = useRef(false);
  priorityDirtyRef.current = priorityDirty;
  // Counts priority edits, so a save only clears dirty state when nothing changed meanwhile.
  const priorityEditSeqRef = useRef(0);
  // Fields this reviewer changed, with the edit sequence of each field's latest change;
  // "keep my edits" takes every other field from the latest revision.
  const priorityEditedRef = useRef(new Map<keyof PriorityInputs,number>());

  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false}},[]);

  function syncPriorityInputs(inputs?:PriorityInputs|null,correctionId:string|null=null){
    distanceRevisionRef.current=correctionId;
    setDistance(inputs?.verified_distance_m!=null?String(inputs.verified_distance_m):'');
    setSource(inputs?.sensitive_place_source??'');
    setCorroboration(inputs?.corroboration!=null?String(inputs.corroboration):'');
    setCorroborationSource(inputs?.corroboration_source??'');
    setOverride(inputs?.override_band??'');
  }

  function markPriorityDirty(...fields:(keyof PriorityInputs)[]){
    if(fields.includes('verified_distance_m')||fields.includes('sensitive_place_source'))setDistanceRechecked(false);
    priorityEditSeqRef.current += 1;
    for (const f of fields) priorityEditedRef.current.set(f, priorityEditSeqRef.current);
    priorityDirtyRef.current = true;
    setPriorityDirty(true);
  }

  function acceptLatestPriority(){
    if (priorityVersion === null || priorityVersion !== caseData.version) return;
    syncPriorityInputs(currentPriorityInputs(priority),priority?.location_correction_id??null);
    priorityEditedRef.current.clear();
    priorityDirtyRef.current = false;
    setPriorityDirty(false);
    setPriorityConflict(false);
    setLoadedVersion(priorityVersion);
  }

  function keepDirtyPriorityEdits(){
    // Only after the current revision's values have loaded and been shown to the reviewer.
    if (priorityVersion === null || priorityVersion !== caseData.version) return;
    // Merge: untouched fields follow the other reviewer's newer values, so saving at this
    // revision cannot silently revert them.
    const latest=currentPriorityInputs(priority);
    const edited=priorityEditedRef.current;
    if(!edited.has('verified_distance_m')){setDistance(latest?.verified_distance_m!=null?String(latest.verified_distance_m):'');distanceRevisionRef.current=priority?.location_correction_id??null}
    if(!edited.has('sensitive_place_source'))setSource(latest?.sensitive_place_source??'');
    if(!edited.has('corroboration'))setCorroboration(latest?.corroboration!=null?String(latest.corroboration):'');
    if(!edited.has('corroboration_source'))setCorroborationSource(latest?.corroboration_source??'');
    if(!edited.has('override_band'))setOverride(latest?.override_band??'');
    setPriorityConflict(false);
    setLoadedVersion(priorityVersion);
  }

  useEffect(()=>{
    op.current=null;
    opSeqRef.current+=1;
    setBusy(false);
    setPriority(null);
    setPriorityVersion(null);
    priorityDirtyRef.current = false;
    priorityEditedRef.current.clear();
    setPriorityDirty(false);
    setPriorityConflict(false);
    setLoadedVersion(null);
    setRelated(null);
    setVisual(null);
    setError('');
    setPriorityReason('');
    setLinkReason('');
    syncPriorityInputs(null);
  },[caseData.id]);

  useEffect(()=>{
    const controller=new AbortController();
    const targetCaseId=caseData.id;
    const targetVersion=caseData.version;
    const isStale=()=>controller.signal.aborted||caseIdRef.current!==targetCaseId||!mountedRef.current;
    // Requests run one at a time; a failed step is reported and the next one still runs.
    async function step(path:string,apply:(data:any)=>void){
      if(isStale())return;
      try{
        const r=await api('/cases/'+targetCaseId+path,{signal:controller.signal});
        if(!isStale())apply(r.data);
      }catch(e){
        if(!isStale())setError((e as Error).message);
      }
    }
    async function load(){
      if(features.priority_rules)await step('/priority',data=>{
        setPriority(data);
        setPriorityVersion(targetVersion);
        if(priorityDirtyRef.current){
          setPriorityConflict(true);
        }else{
          syncPriorityInputs(currentPriorityInputs(data),data?.location_correction_id??null);
          setPriorityConflict(false);
          setLoadedVersion(targetVersion);
        }
      });
      if(features.related_observations)await step('/related',setRelated);
      if(features.visual_cue_ai)await step('/visual-cues',setVisual);
    }
    void load();
    return()=>controller.abort();
  },[caseData.id,caseData.version,features.priority_rules,features.related_observations,features.visual_cue_ai]);

  async function mutate(path:string,body:any,expectedVersion=caseData.version){
    const targetCaseId=caseData.id;
    const opSeq=++opSeqRef.current;
    const editSeq=priorityEditSeqRef.current;
    setBusy(true);setError('');
    const payload={...body,expected_version:expectedVersion};
    const serialized=`${targetCaseId}:${path}:${JSON.stringify(payload)}`;
    if(op.current?.body!==serialized)op.current={body:serialized,key:crypto.randomUUID()};
    try{
      await post('/cases/'+targetCaseId+'/'+path,payload,op.current.key);
      if(caseIdRef.current!==targetCaseId||!mountedRef.current)return;
      op.current=null;
      if(path==='priority'&&priorityEditSeqRef.current===editSeq){
        setPriorityReason('');
        priorityDirtyRef.current=false;
        priorityEditedRef.current.clear();
        setPriorityDirty(false);
        setPriorityConflict(false);
      }else if(path==='priority'){
        // Newer edits arrived mid-request: forget only fields the server has now acknowledged,
        // so conflict recovery cannot replay an already-saved value over a newer one.
        for(const [field,seq] of priorityEditedRef.current)if(seq<=editSeq)priorityEditedRef.current.delete(field);
      }else if(path==='related'){
        setLinkReason('');
      }
      onChanged();
    }catch(e){
      if(caseIdRef.current===targetCaseId&&mountedRef.current){
        setError((e as Error).message);
        // A newer case revision exists: reload it so the conflict actions appear. Edits stay dirty.
        if(e instanceof ApiError&&e.status===409){op.current=null;onChanged();}
      }
    }finally{
      if(mountedRef.current&&opSeqRef.current===opSeq)setBusy(false);
    }
  }

  if(!Object.values(features).some(Boolean))return null;
  const priorityVersionReady=loadedVersion!==null&&loadedVersion===caseData.version&&!priorityConflict;
  const distanceNeedsRecheck=distance!==''&&Boolean(priority?.verified_distance_stale||distanceRevisionRef.current!==(priority?.location_correction_id??null));
  return <section className="panel optional-review-context"><h2>Optional review context</h2><ErrorNotice error={error}/>{features.priority_rules&&<><h3>Inspection priority</h3>{priority&&<><p>{priority.override_band?'Reviewer override: '+priority.override_band:priority.band} · {priority.score??`${priority.lower}–${priority.upper}`} · {priority.rule_version} · calculated {priority.as_of}</p><p>{priority.limitations}</p>{priority.verified_distance_stale&&<p className="notice">The previously verified distance predates the latest location correction. Verify the distance again for the current position.</p>}{priority.suggested_sensitive&&<p className="notice sensitive-context">Detected nearest sensitive place: <strong>{priority.suggested_sensitive.name}</strong> ({priority.suggested_sensitive.kind}) · {Math.round(priority.suggested_sensitive.distance_m)} m · {priority.suggested_sensitive.verified?'Verified':'Unverified'} ({priority.suggested_sensitive.source}) {priority.suggested_sensitive.verified?<button type="button" className="button secondary" onClick={()=>{markPriorityDirty('verified_distance_m','sensitive_place_source');setDistance(String(Math.round(priority.suggested_sensitive.distance_m)));setSource(`${priority.suggested_sensitive.name}: ${priority.suggested_sensitive.source}`)}}>Use detected distance</button>:'· Verify place coordinate in Settings before scoring distance.'}</p>}<dl>{Object.entries(priority.components).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v===null?'Unknown':String(v)}</dd></div>)}</dl><details><summary>Review priority context and override</summary>{priorityConflict&&<div className="notice error" role="alert"><p>This case updated to revision {caseData.version} while you had unsaved priority edits.</p><button type="button" className="button secondary" disabled={busy||priorityVersion!==caseData.version} onClick={acceptLatestPriority}>Load latest values</button> <button type="button" className="button secondary" disabled={busy||priorityVersion!==caseData.version} onClick={keepDirtyPriorityEdits}>Keep my edits for revision {caseData.version}</button></div>}<form className="access-form" onSubmit={e=>{e.preventDefault();if(!priorityVersionReady||loadedVersion===null||(distanceNeedsRecheck&&!distanceRechecked))return;void mutate('priority',{verified_distance_m:distance!==''?Number(distance):null,sensitive_place_source:source,corroboration:corroboration!==''?Number(corroboration):null,corroboration_source:corroborationSource,override_band:override||null,reason:priorityReason},loadedVersion)}}>{distanceNeedsRecheck&&<label><input type="checkbox" checked={distanceRechecked} onChange={e=>{setDistanceRechecked(e.target.checked);markPriorityDirty()}}/>I have rechecked this distance and source for the corrected position.</label>}<label>Verified sensitive-place distance in meters<input type="number" min="0" max="1000000" value={distance} onChange={e=>{markPriorityDirty('verified_distance_m');setDistance(e.target.value)}}/></label><label>Sensitive-place source and verification<input value={source} maxLength={500} onChange={e=>{markPriorityDirty('sensitive_place_source');setSource(e.target.value)}} required={distance!==''}/></label><label>Corroboration<select value={corroboration} onChange={e=>{markPriorityDirty('corroboration');setCorroboration(e.target.value)}}><option value="">Unknown</option><option value="0">Reviewed: none</option><option value="0.5">Independent corroboration</option><option value="1">Field observation</option></select></label><label>Corroboration source<input value={corroborationSource} maxLength={500} required={corroboration!==''} onChange={e=>{markPriorityDirty('corroboration_source');setCorroborationSource(e.target.value)}}/></label><label>Priority override<select value={override} onChange={e=>{markPriorityDirty('override_band');setOverride(e.target.value)}}><option value="">Use calculated band</option><option value="inspect_first">Inspect first</option><option value="routine">Routine</option><option value="lower">Lower</option></select></label><label>Priority reason<textarea value={priorityReason} required onChange={e=>{markPriorityDirty();setPriorityReason(e.target.value)}}/></label><button className="button" disabled={busy||!navigator.onLine||!priorityVersionReady||(distanceNeedsRecheck&&!distanceRechecked)}>Record priority review</button></form><h4>Context history</h4>{priority.history.map((h:any)=><p key={h.id}>{h.created_at} · {h.reason} · {JSON.stringify(h.inputs)}</p>)}</details></>}</>}{features.related_observations&&<><h3>Related observations</h3>{related&&<><p>{related.limitations}</p><label>Link reason<input value={linkReason} maxLength={2000} onChange={e=>setLinkReason(e.target.value)}/></label>{!related.candidates.length&&<p>No direct located candidates in this window.</p>}{related.candidates.map((x:any)=><article key={x.id}><CaseLink to={'/console/cases/'+x.id} onNavigate={onNavigate}>{x.landmark_text||x.id.slice(0,8)}</CaseLink>{(x.correction_id||x.source_correction_id)&&<p>Distance uses a recorded reviewer correction; original coordinates are preserved.</p>}<p>{x.distance_m}m{x.accuracy_m!=null?` · ±${Math.round(x.accuracy_m)}m`:''} · {x.observed_at} · {x.byte_reuse?'Exact byte reuse; independence not established':'No matched byte hash'}</p><button className="button secondary" disabled={busy||!linkReason.trim()||!navigator.onLine||related.links.some((l:any)=>l.related_case_id===x.id||l.case_id===x.id)} onClick={()=>void mutate('related',{related_case_id:x.id,reason:linkReason})}>Link observation {x.id.slice(0,8)}</button></article>)}<h4>Direct link history</h4>{related.links.map((l:any,i:number)=><p key={i}>{l.created_at} · {l.reason} · <CaseLink to={'/console/cases/'+(l.case_id===caseData.id?l.related_case_id:l.case_id)} onNavigate={onNavigate}>Open linked case</CaseLink></p>)}</>}</>}{features.visual_cue_ai&&<details><summary>Visual-cue assistance</summary><p>{visual?.state||'Loading'} · {visual?.reason}</p><p>{visual?.limitations}</p></details>}</section>;
}
