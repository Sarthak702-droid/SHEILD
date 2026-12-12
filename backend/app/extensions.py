"""Scoped P1 exports and opt-in M1 review context; no external feeds or automatic decisions."""
import csv,hashlib,hmac,io,json,math,os,uuid
import psycopg
from datetime import date,datetime,time,timezone,timedelta
from zoneinfo import ZoneInfo,ZoneInfoNotFoundError
from fastapi import APIRouter,Depends,Query,Request
from pydantic import Field,model_validator
from psycopg.types.json import Jsonb
from .db import one,rows
from .security import actor,authorized_transaction,require_capability,fail,ident,safe,command,resource,lock_case,event
from .models import Explain,Strict
from .configuration import configuration,DEFAULT
from .geofencing import evaluate_report_geofence,list_sensitive_places,nearest_sensitive_for_report,site_geofence_summary
router=APIRouter(prefix='/api/v1')
def envelope(x,request:Request):return {'data':safe(x),'request_id':request.state.request_id}
FLAGS=('priority_rules','related_observations','observation_map','visual_cue_ai')
LIMITATION='Synthetic demonstration; reported observations are not AQI measurements, proof of a violation or a safe-air declaration.'
STATES={'received','under_review','needs_information','assigned','inspected','mitigation_pending','closure_review','closed','unsupported'}
def resolve_tz(tz_name:str|None=None):
    if tz_name:
        # Malformed keys (e.g. '../x', embedded NULs) raise ValueError/OSError rather than ZoneInfoNotFoundError.
        try:return ZoneInfo(tz_name)
        except (ZoneInfoNotFoundError,ValueError,OSError):fail(422,'Unknown timezone.')
    configured=os.environ.get('SHIELD_TIMEZONE')
    if configured:
        try:return ZoneInfo(configured)
        except (ZoneInfoNotFoundError,ValueError,OSError):pass
    # None means the server's local zone; date_bounds resolves each midnight separately so DST is honoured.
    return None
def date_bounds(received_from:date|None,received_to:date|None,tz_name:str|None=None):
    # Calendar dates are local to the requesting reviewer; compare as half-open timestamptz ranges.
    if received_from is None and received_to is None:return None,None
    tz=resolve_tz(tz_name)
    def midnight(day:date):
        naive=datetime.combine(day,time.min)
        return naive.replace(tzinfo=tz) if tz else naive.astimezone()
    start=midnight(received_from) if received_from else None
    if received_to and received_to>=date.max:fail(422,'Choose an end date before 9999-12-31.')
    end=midnight(received_to+timedelta(days=1)) if received_to else None
    return start,end
def feature_flags(c,site):return {name:bool(configuration(c,site)['configuration'].get('features',{}).get(name,False)) for name in FLAGS}
def enabled(c,u,site,flag):
    require_capability(u,site,'case.review')
    if not feature_flags(c,site)[flag]:fail(404,'This optional feature is disabled for this site.')
def audit(c,u,action,id):c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],u['id'],action,id,u['request'].state.request_id))
class ExportGrant(Explain):
    site_id:uuid.UUID
    user_id:uuid.UUID
    active:bool
    expected_version:int=Field(ge=0)
@router.post('/access/export-grants')
def export_grant(body:ExportGrant,request:Request,u=Depends(actor)):
    require_capability(u,body.site_id,'access.manage')
    if str(body.user_id)==str(u['id']):fail(403,'Another site administrator must change your export privilege.')
    with authorized_transaction(u) as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('access:'+str(body.site_id),))
        if not one(c,"SELECT 1 FROM memberships m JOIN sites s ON s.id=m.site_id WHERE m.site_id=%s AND m.user_id=%s AND m.role='tenant_admin' AND m.active AND s.active",(body.site_id,u['id'])):fail(403,'Administration access was revoked.')
        def perform():
            if body.active and not one(c,"SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id JOIN sites s ON s.id=m.site_id AND s.active WHERE m.site_id=%s AND m.user_id=%s AND m.role='reviewer' AND m.active AND u.active",(body.site_id,body.user_id)):fail(409,'Export access requires a currently active reviewer at this site.')
            old=one(c,'SELECT version FROM site_export_grants WHERE site_id=%s AND user_id=%s ORDER BY version DESC LIMIT 1',(body.site_id,body.user_id))
            version=old['version'] if old else 0
            if version!=body.expected_version:fail(409,'Export grant changed. Refresh before retrying.')
            c.execute('INSERT INTO site_export_grants(tenant_id,site_id,user_id,version,active,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(u['tenant_id'],body.site_id,body.user_id,version+1,body.active,u['id'],body.reason));audit(c,u,'export_privilege_changed',body.user_id)
            return {'version':version+1,'active':body.active}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)
class ExportRequest(Strict):
    site_id:uuid.UUID
    received_from:date
    received_to:date
    states:list[str]=Field(default_factory=list,max_length=8)
    format:str=Field(default='csv',pattern='^csv$')
    tz:str|None=Field(default=None,max_length=64)
    @model_validator(mode='after')
    def window(self):
        if self.received_to<self.received_from or (self.received_to-self.received_from).days>366:raise ValueError('Choose an ordered date range of at most 366 days.')
        if any(x not in STATES for x in self.states):raise ValueError('Unknown case state.')
        return self

def export_access(c,u,site):
    require_capability(u,site,'case.review')
    latest=one(c,'SELECT active FROM site_export_grants WHERE site_id=%s AND user_id=%s ORDER BY version DESC LIMIT 1',(site,u['id']))
    if not latest or not latest['active']:fail(403,'A separate site export grant is required.')
@router.post('/exports',status_code=201)
def create_export(body:ExportRequest,request:Request,u=Depends(actor)):
    start_at,end_at=date_bounds(body.received_from,body.received_to,body.tz)
    with authorized_transaction(u) as c:
        export_access(c,u,body.site_id)
        def perform():
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('export-quota:'+str(u['tenant_id']),))
            c.execute('DELETE FROM private_exports WHERE id IN (SELECT id FROM private_exports WHERE tenant_id=%s AND expires_at<=now() ORDER BY expires_at,id LIMIT 100)',(u['tenant_id'],))
            actor_active=one(c,'SELECT count(*) AS n FROM private_exports WHERE tenant_id=%s AND actor_id=%s AND expires_at>now()',(u['tenant_id'],u['id']))['n']
            tenant_active=one(c,'SELECT count(*) AS n FROM private_exports WHERE tenant_id=%s AND expires_at>now()',(u['tenant_id'],))['n']
            if actor_active>=10 or tenant_active>=50:fail(429,'Too many active exports. Download or wait for an existing export to expire before generating another.')
            data=rows(c,"""
                SELECT c.id AS case_id,c.status,c.disposition,r.id AS report_id,r.category,r.landmark_text,r.description,r.observed_at,r.received_at,
                  COALESCE((SELECT jsonb_agg(jsonb_build_object('event_type',ce.event_type,'version',ce.version,'occurred_at',ce.occurred_at) ORDER BY ce.version) FROM case_events ce WHERE ce.case_id=c.id),'[]'::jsonb) AS timeline,
                  COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',res.kind,'created_at',res.created_at,'payload',res.payload) ORDER BY res.created_at,res.id) FROM results res WHERE res.case_id=c.id),'[]'::jsonb) AS raw_results
                FROM cases c JOIN reports r ON r.id=c.primary_report_id
                WHERE c.site_id=%s AND r.received_at >= %s AND r.received_at < %s AND (%s OR c.status=ANY(%s))
                ORDER BY r.received_at,c.id LIMIT 501
            """,(body.site_id,start_at,end_at,not body.states,body.states))
            if len(data)>500:fail(422,'More than 500 cases match. Narrow the date range or state filter.')
            for item in data:
                raw_results=item.pop('raw_results') or []
                item['results']=[{'kind':row['kind'],'created_at':row['created_at'],**{key:row['payload'][key] for key in ('finding','action_type','visited_at','occurred_at','note') if key in row['payload']}} for row in raw_results]
            eid=ident();c.execute("INSERT INTO private_exports(id,tenant_id,site_id,actor_id,filters,snapshot,expires_at) VALUES(%s,%s,%s,%s,%s,%s,now()+interval '15 minutes')",(eid,u['tenant_id'],body.site_id,u['id'],Jsonb(body.model_dump(mode='json')),Jsonb(safe(data))));audit(c,u,'export_created',eid)
            return {'id':eid,'state':'ready','count':len(data),'expires_in_seconds':900}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)
@router.get('/exports')
def export_history(site_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        export_access(c,u,site_id)
        items=rows(c,"SELECT id,filters,created_at,expires_at,CASE WHEN expires_at>now() THEN 'ready' ELSE 'expired' END AS state FROM private_exports WHERE site_id=%s AND actor_id=%s ORDER BY created_at DESC,id DESC LIMIT 30",(site_id,u['id']))
    return envelope(items,request)
def cell(v):
    text='' if v is None else str(v)
    if text.lstrip().startswith(('=','+','-','@')) or text.startswith(('\t','\r','\n')):text="'"+text
    return text
@router.get('/exports/{export_id}')
def download_export(export_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        item=resource(c,'private_exports',export_id)
        if item['actor_id']!=u['id']:fail(404,'Export is not available to this account.')
        export_access(c,u,item['site_id'])
        if item['expires_at']<=datetime.now(timezone.utc):fail(410,'Export expired. Generate a fresh authorized snapshot.')
        audit(c,u,'export_downloaded',export_id)
        output=io.StringIO(newline='');w=csv.writer(output)
        fields=['case_id','report_id','status','category','landmark_text','description','observed_at','received_at','disposition']
        w.writerow(fields+['timeline','results','limitations'])
        for row in item['snapshot']:w.writerow([cell(row.get(k)) for k in fields]+[cell(json.dumps(row['timeline'])),cell(json.dumps(row['results'])),LIMITATION])
    return envelope({'id':export_id,'format':'csv','content':output.getvalue(),'cases':item['snapshot'],'limitations':LIMITATION,'created_at':item['created_at'],'expires_at':item['expires_at']},request)

@router.get('/public/config')
def public_config(request:Request):return envelope({'public_landing':os.environ.get('SHIELD_PUBLIC_LANDING','1')!='0'},request)

@router.get('/sites/{site_id}/map')
def observation_map(site_id:uuid.UUID,received_from:date,received_to:date,request:Request,tz:str|None=Query(default=None,max_length=64),u=Depends(actor)):
    if received_to<received_from or (received_to-received_from).days>31:fail(422,'Map date window must be at most 31 days.')
    start_at,end_at=date_bounds(received_from,received_to,tz)
    with authorized_transaction(u) as c:
        enabled(c,u,site_id,'observation_map')
        points=rows(c,"""
            SELECT c.id,c.status,r.observed_at,r.landmark_text,r.correction_id,
              round(ST_X(r.location::geometry)::numeric,2) longitude,
              round(ST_Y(r.location::geometry)::numeric,2) latitude,
              GREATEST(COALESCE(r.accuracy_m,0),1600) AS uncertainty_m,
              CASE
                WHEN s.boundary IS NULL THEN 'unconfigured'
                WHEN ST_Covers(s.boundary, r.location) THEN 'inside_site'
                WHEN ST_DWithin(s.boundary, r.location, s.buffer_m) THEN 'buffer_zone'
                ELSE 'outside_site'
              END AS geofence_status,
              (SELECT round(ST_Distance(sp.location, ST_SetSRID(ST_MakePoint(round(ST_X(r.location::geometry)::numeric,2)::float, round(ST_Y(r.location::geometry)::numeric,2)::float), 4326)::geography)::numeric,1)::float
               FROM sensitive_places sp WHERE sp.site_id=c.site_id AND ST_DWithin(sp.location, ST_SetSRID(ST_MakePoint(round(ST_X(r.location::geometry)::numeric,2)::float, round(ST_Y(r.location::geometry)::numeric,2)::float), 4326)::geography, 50000)
               ORDER BY ST_Distance(sp.location, ST_SetSRID(ST_MakePoint(round(ST_X(r.location::geometry)::numeric,2)::float, round(ST_Y(r.location::geometry)::numeric,2)::float), 4326)::geography) ASC, sp.id ASC LIMIT 1) AS nearest_sensitive_m
            FROM cases c
            JOIN effective_report_locations r ON r.id=c.primary_report_id
            JOIN sites s ON s.id=c.site_id
            WHERE c.site_id=%s AND r.location IS NOT NULL AND r.received_at >= %s AND r.received_at < %s
            ORDER BY r.received_at,c.id LIMIT 501
        """,(site_id,start_at,end_at))
        if len(points)>500:fail(422,'Narrow the map window to 500 located observations or fewer.')
        geofence=site_geofence_summary(c,site_id)
        places=list_sensitive_places(c,site_id)
        from .telemetry import latest_roads
        telemetry=latest_roads(c,site_id)
        summary={k:0 for k in ('inside_site','buffer_zone','outside_site','unconfigured')}
        for p in points:
            summary[p['geofence_status']]=summary.get(p['geofence_status'],0)+1
    return envelope({'points':points,'telemetry':telemetry,'boundary_geojson':geofence['boundary_geojson'],'buffer_m':geofence['buffer_m'],'boundary_source':geofence['boundary_source'],'sensitive_places':places,'geofence_summary':summary,'as_of':datetime.now(timezone.utc),'legend':'Reported observations; not a measured pollution surface','location_notice':'Report coordinates rounded to 0.01 degree; uncertainty at least 1.6 km. Virtual road markers are demonstration coordinates. No resident home pins. Base tiles loaded online from OpenStreetMap when available.'},request)

def candidates(c,case):
    return rows(c,"SELECT x.id,x.status,r.landmark_text,r.observed_at,r.accuracy_m,r.correction_id,s.correction_id AS source_correction_id,round(ST_Distance(r.location,s.location)) distance_m,EXISTS(SELECT 1 FROM media_assets a JOIN media_assets b ON b.sha256=a.sha256 AND b.sha256 IS NOT NULL WHERE a.report_id=s.id AND b.report_id=r.id) AS byte_reuse FROM cases x JOIN effective_report_locations r ON r.id=x.primary_report_id JOIN effective_report_locations s ON s.id=%s WHERE x.site_id=%s AND x.id<>%s AND r.location IS NOT NULL AND s.location IS NOT NULL AND ST_DWithin(r.location,s.location,250) AND abs(extract(epoch FROM r.observed_at-s.observed_at))<=86400 ORDER BY distance_m,x.id LIMIT 50",(case['primary_report_id'],case['site_id'],case['id']))
class LinkRequest(Explain):
    related_case_id:uuid.UUID
    expected_version:int=Field(ge=1)
@router.get('/cases/{case_id}/related')
def related(case_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);enabled(c,u,case['site_id'],'related_observations')
        found=candidates(c,case);links=rows(c,'SELECT case_id,related_case_id,reason,created_at FROM case_links WHERE site_id=%s AND (case_id=%s OR related_case_id=%s) ORDER BY created_at',(case['site_id'],case_id,case_id))
    return envelope({'candidates':found,'links':links,'limitations':'250m / 24h candidate window is a design hypothesis. Exact byte reuse is not proof of fraud. Links preserve each original and do not imply a common source.'},request)
@router.post('/cases/{case_id}/related')
def link_related(case_id:uuid.UUID,body:LinkRequest,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);enabled(c,u,case['site_id'],'related_observations')
        def perform():
            if case_id==body.related_case_id:fail(422,'Choose a different observation to link.')
            pair=sorted([str(case_id),str(body.related_case_id)]);c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('related:'+':'.join(pair),))
            # Both cases change: lock them in sorted id order so concurrent opposite-direction links cannot deadlock.
            locked={}
            for cid in pair:
                if cid==str(case_id):locked[cid]=lock_case(c,case_id,body.expected_version)
                else:
                    other_row=one(c,'SELECT * FROM cases WHERE id=%s FOR UPDATE',(body.related_case_id,))
                    if not other_row or other_row['site_id']!=case['site_id']:fail(422,'Choose a current direct candidate from this site and window.')
                    locked[cid]=other_row
            current=locked[str(case_id)];other=locked[str(body.related_case_id)]
            if str(body.related_case_id) not in {str(x['id']) for x in candidates(c,current)}:fail(422,'Choose a current direct candidate from this site and window.')
            exists=one(c,'SELECT id FROM case_links WHERE (case_id=%s AND related_case_id=%s) OR (case_id=%s AND related_case_id=%s)',(case_id,body.related_case_id,body.related_case_id,case_id))
            if exists:fail(409,'These observations are already directly linked.')
            lid=ident();c.execute('INSERT INTO case_links(id,tenant_id,site_id,case_id,related_case_id,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(lid,u['tenant_id'],current['site_id'],case_id,body.related_case_id,u['id'],body.reason))
            current['version']+=1;c.execute('UPDATE cases SET version=%s WHERE id=%s',(current['version'],case_id));event(c,u,current,'related_observation_linked',body.model_dump(mode='json'))
            other['version']+=1;c.execute('UPDATE cases SET version=%s WHERE id=%s',(other['version'],body.related_case_id));event(c,u,other,'related_observation_linked',{'case_id':str(case_id),'related_case_id':str(body.related_case_id),'reason':body.reason})
            return {'id':lid,'case_version':current['version'],'related_case_version':other['version']}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)

def priority_score(visual,location_usable,nearby,independent,age,corroboration,as_of):
    values={'V':visual,'N':nearby,'R':None if independent is None else min(1,max(0,independent-1)/3),'A':min(1,max(0,age)/24),'C':corroboration};weights={'V':30,'N':25,'R':20,'A':15,'C':10}
    low=sum(weights[k]*(v or 0) for k,v in values.items());high=sum(weights[k]*(1 if v is None else v) for k,v in values.items());rnd=lambda x:math.floor(x+0.5)
    score=rnd(low) if abs(low-high)<1e-8 and visual is not None and location_usable else None
    return {'rule_version':'inspection-v1','as_of':as_of,'components':values,'lower':rnd(low),'upper':rnd(high),'score':score,'band':'needs_review' if visual is None or not location_usable or score is None else 'inspect_first' if score>=70 else 'routine' if score>=40 else 'lower','limitations':'Inspection order heuristic; not AQI, a health probability, safe air or proof of a violation.'}
class PriorityReview(Explain):
    expected_version:int=Field(ge=1)
    verified_distance_m:float|None=Field(default=None,ge=0,le=1000000)
    sensitive_place_source:str=Field(default='',max_length=500)
    corroboration:float|None=Field(default=None,ge=0,le=1)
    corroboration_source:str=Field(default='',max_length=500)
    override_band:str|None=Field(default=None,pattern='^(inspect_first|routine|lower)$')
    @model_validator(mode='after')
    def provenance(self):
        if self.verified_distance_m is not None and not self.sensitive_place_source.strip():raise ValueError('Verified proximity requires source provenance.')
        if self.corroboration is not None and not self.corroboration_source.strip():raise ValueError('Corroboration requires source provenance.')
        return self
def priority_contexts(c,cases,as_of):
    if not cases:return {}
    ids=[case['id'] for case in cases];report_ids=[case['primary_report_id'] for case in cases]
    site=cases[0]['site_id'];flags=feature_flags(c,site)
    reports={row['id']:row for row in rows(c,'SELECT id,site_id,location,accuracy_m,received_at,observed_at,correction_id FROM effective_report_locations WHERE id=ANY(%s::uuid[])',(report_ids,))}
    history={case_id:[] for case_id in ids}
    for row in rows(c,"SELECT case_id,id,inputs,reason,created_at FROM (SELECT p.*,row_number() OVER(PARTITION BY case_id ORDER BY created_at DESC,id DESC) AS position FROM priority_reviews p WHERE case_id=ANY(%s::uuid[]) AND created_at<=%s) ranked WHERE position<=30 ORDER BY case_id,created_at DESC,id DESC",(ids,as_of)):
        case_id=row.pop('case_id');history[case_id].append(row)
    counts={}
    if flags['related_observations']:
        counts={row['report_id']:row['n'] for row in rows(c,"SELECT s.id AS report_id,LEAST(count(DISTINCT r.reporter_id),count(DISTINCT COALESCE(bytes.sha,r.reporter_id::text))) AS n FROM effective_report_locations s JOIN effective_report_locations r ON r.site_id=s.site_id AND r.received_at<=%s AND r.location IS NOT NULL AND r.accuracy_m<=250 AND ST_DWithin(r.location,s.location,250) AND abs(extract(epoch FROM r.observed_at-s.observed_at))<=86400 LEFT JOIN LATERAL(SELECT min(m.sha256) AS sha FROM media_assets m WHERE m.report_id=r.id AND m.sha256 IS NOT NULL AND m.purpose='source' AND m.state='ready') bytes ON true WHERE s.id=ANY(%s::uuid[]) AND s.location IS NOT NULL AND s.accuracy_m<=250 GROUP BY s.id",(as_of,report_ids))}
    suggested={};verified={}
    for only_verified,target in [(False,suggested),(True,verified)]:
        nearest=rows(c,"SELECT r.id AS report_id,sp.* FROM effective_report_locations r LEFT JOIN LATERAL(SELECT p.id,p.name,p.kind,p.source,p.verified,p.verified_at,round(ST_Distance(p.location,r.location)::numeric,1)::float AS distance_m FROM sensitive_places p WHERE p.site_id=r.site_id AND (NOT %s OR p.verified) AND ST_DWithin(p.location,r.location,50000) ORDER BY ST_Distance(p.location,r.location),p.id LIMIT 1) sp ON true WHERE r.id=ANY(%s::uuid[]) AND r.location IS NOT NULL",(only_verified,report_ids))
        for row in nearest:
            report_id=row.pop('report_id');target[report_id]=row if row['id'] else None
    telemetry_cases={r['case_id'] for r in rows(c,'SELECT case_id FROM telemetry_incidents WHERE case_id=ANY(%s::uuid[]) AND created_at<=%s',(ids,as_of))}
    sensor_trigger_cases={r['case_id'] for r in rows(c,"SELECT case_id FROM sensor_events WHERE case_id=ANY(%s::uuid[]) AND kind='dust_spike' AND created_at<=%s",(ids,as_of))}
    sensor_evidence={r['report_id']:r for r in rows(c,'''WITH latest AS (
        SELECT DISTINCT ON(s.device_id) s.*,d.source FROM sensor_readings s JOIN sensor_devices d ON d.id=s.device_id AND d.active
        WHERE s.site_id=%s AND s.received_at<=%s AND s.recorded_at<=%s
        AND s.recorded_at>=%s::timestamptz-interval '5 minutes' ORDER BY s.device_id,s.recorded_at DESC)
        SELECT r.id report_id,max(s.pm10) pm10,bool_or(s.source='virtual_open_meteo') virtual
        FROM effective_report_locations r JOIN latest s ON s.site_id=r.site_id AND ST_DWithin(s.location,r.location,500)
        WHERE r.id=ANY(%s::uuid[]) AND s.status IN ('ok','dust_spike') GROUP BY r.id''',(site,as_of,as_of,as_of,report_ids))}
    contexts={}
    for case in cases:
        report=reports[case['primary_report_id']];past=history[case['id']];inputs=past[0]['inputs'] if past else {}
        # Location-quality uncertainty is retained; no fabricated proximity dataset. A reviewer-verified
        # distance with provenance populates N even when the raw reporter GPS is missing or imprecise.
        gps_usable=report['location'] is not None and report['accuracy_m'] is not None and report['accuracy_m']<=250
        reviewer_distance=inputs.get('verified_distance_m')
        reviewer_verified=reviewer_distance is not None and bool(str(inputs.get('sensitive_place_source') or '').strip()) and inputs.get('location_correction_id')==safe(report['correction_id'])
        usable=gps_usable or reviewer_verified
        sensitive=verified.get(report['id'])
        # Reviewer verification wins; a geofenced verified place only counts when the raw GPS is precise enough.
        if reviewer_verified:nearby=max(0,1-reviewer_distance/500)
        elif gps_usable and sensitive:nearby=max(0,1-sensitive['distance_m']/500)
        else:nearby=None
        sensor=sensor_evidence.get(report['id'])
        corroboration=min(1.0,sensor['pm10']/350.0) if sensor else inputs.get('corroboration')
        result=priority_score({'relevant':1,'uncertain':.5,'not_relevant':0}.get(case['visual_relevance']),usable,nearby,counts.get(report['id']) if gps_usable else None,(as_of-report['received_at']).total_seconds()/3600,corroboration,as_of)
        if sensor:
            result={**result,'sensor_corroboration':safe(sensor),'limitations':result['limitations']+(' Nearby virtual model feed; simulated corroboration, not independent measured evidence.' if sensor['virtual'] else ' Nearby healthy physical sensor within 500 m; verify calibration.')}
            if sensor['pm10']>=300:result['band']='inspect_first'
        if case['id'] in telemetry_cases:
            result={**result,'band':'inspect_first','limitations':result['limitations']+' Virtual telemetry demo trigger (PM10 ≥250 µg/m³); requires human inspection, not a regulatory AQI classification.'}
        if case['id'] in sensor_trigger_cases:
            result={**result,'band':'inspect_first','limitations':result['limitations']+' Recorded sensor dust-spike incident: inspection priority persists after baseline recovery. Current corroboration still excludes fouled or stale readings; human review is required.'}
        contexts[case['id']]={**result,'verified_distance_stale':reviewer_distance is not None and not reviewer_verified,'location_correction_id':report['correction_id'],'override_band':inputs.get('override_band'),'suggested_sensitive':suggested.get(report['id']),'history':past}
    return contexts

def priority_context(c,case,as_of):
    return priority_contexts(c,[case],as_of)[case['id']]

@router.get('/cases/{case_id}/priority')
def priority(case_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u,repeatable_read=True) as c:
        case=resource(c,'cases',case_id);enabled(c,u,case['site_id'],'priority_rules');result=priority_context(c,case,datetime.now(timezone.utc))
    return envelope(result,request)

@router.post('/cases/{case_id}/priority')
def review_priority(case_id:uuid.UUID,body:PriorityReview,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);enabled(c,u,case['site_id'],'priority_rules')
        def perform():
            current=lock_case(c,case_id,body.expected_version);pid=ident();baseline=priority_context(c,current,datetime.now(timezone.utc));inputs={**body.model_dump(mode='json'),'location_correction_id':safe(baseline['location_correction_id']),'source_score':safe({k:v for k,v in baseline.items() if k!='history'})};c.execute('INSERT INTO priority_reviews(id,tenant_id,site_id,case_id,actor_id,inputs,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,u['tenant_id'],current['site_id'],case_id,u['id'],Jsonb(inputs),body.reason));current['version']+=1;c.execute('UPDATE cases SET version=%s WHERE id=%s',(current['version'],case_id));event(c,u,current,'priority_context_reviewed',body.model_dump(mode='json'));return {'id':pid,'case_version':current['version']}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)
@router.get('/cases/{case_id}/visual-cues')
def visual_cues(case_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);enabled(c,u,case['site_id'],'visual_cue_ai')
    return envelope({'state':'unavailable','model_version':None,'suggestions':[],'reason':'No evaluated, licensed local model is configured. Continue human review.','limitations':'Photos do not measure concentration or establish cargo, source ownership or a violation.'},request)

@router.get('/sites/{site_id}/priority-queue')
def priority_queue(site_id:uuid.UUID,request:Request,status:str|None=None,received_from:date|None=None,received_to:date|None=None,tz:str|None=Query(default=None,max_length=64),cursor:uuid.UUID|None=None,as_of:datetime|None=None,snapshot:str|None=Query(default=None,pattern='^[0-9a-f]{64}$'),u=Depends(actor)):
    provided_as_of=as_of is not None
    if as_of and not as_of.tzinfo:fail(409,'Priority view expired. Refresh its first page.')
    start_at,end_at=date_bounds(received_from,received_to,tz)
    # An unfiltered first load scores the newest active cases instead of failing once a site has 201 cases.
    # 'all' is the explicit All states choice; an unfiltered request defaults to active cases.
    effective_status=None if status=='all' else 'active' if status is None and received_from is None and received_to is None else status
    if effective_status=='active':status_clause,status_args="c.status NOT IN ('closed','unsupported')",()
    else:status_clause,status_args="(%s::text IS NULL OR c.status=%s)",(effective_status,effective_status)
    bounded_default=effective_status=='active' and received_from is None and received_to is None
    order_and_limit="ORDER BY r.received_at DESC,c.id DESC LIMIT 200" if bounded_default else "ORDER BY r.received_at,c.id LIMIT 201"
    with authorized_transaction(u,repeatable_read=True) as c:
        enabled(c,u,site_id,'priority_rules')
        c.execute('SELECT pg_advisory_xact_lock_shared(hashtextextended(%s,0))',('geofence:'+str(site_id),))
        now=one(c,'SELECT clock_timestamp() AS now')['now']
        if as_of and (as_of>now or as_of<now-timedelta(minutes=5)):fail(409,'Priority view expired. Refresh its first page.')
        as_of=as_of or now
        if cursor:
            if not provided_as_of:fail(409,'Priority queue changed. Refresh its first page.')
            changed=one(c,
                "SELECT EXISTS(SELECT 1 FROM priority_reviews pr JOIN cases ca ON ca.id=pr.case_id JOIN reports r ON r.id=ca.primary_report_id WHERE pr.site_id=%s AND r.received_at<=%s AND pr.created_at>%s)"
                " OR EXISTS(SELECT 1 FROM case_links cl WHERE cl.site_id=%s AND cl.created_at>%s)"
                " OR EXISTS(SELECT 1 FROM case_events ce JOIN cases ca ON ca.id=ce.case_id JOIN reports r ON r.id=ca.primary_report_id WHERE ca.site_id=%s AND r.received_at<=%s AND ce.occurred_at>=%s)"
                " OR EXISTS(SELECT 1 FROM media_assets m JOIN cases ca ON ca.primary_report_id=m.report_id JOIN reports r ON r.id=ca.primary_report_id WHERE ca.site_id=%s AND r.received_at<=%s AND (m.created_at>%s OR m.validated_at>%s))"
                " OR EXISTS(SELECT 1 FROM site_config_publications WHERE site_id=%s AND published_at>%s)"
                " OR EXISTS(SELECT 1 FROM sensitive_places sp WHERE sp.site_id=%s AND sp.created_at>%s)"
                " OR EXISTS(SELECT 1 FROM audit_events ae WHERE ae.resource_id=%s AND ae.action IN ('site_sensitive_places_changed','sensitive_places_osm_imported','site_geofence_demo_seeded') AND ae.created_at>%s) AS changed",
                (site_id,as_of,as_of,site_id,as_of,site_id,as_of,as_of,site_id,as_of,as_of,as_of,site_id,as_of,site_id,as_of,site_id,as_of),
            )['changed']
            if changed or one(c,'SELECT EXISTS(SELECT 1 FROM sensor_readings WHERE site_id=%s AND received_at>%s) AS changed',(site_id,as_of))['changed']:fail(409,'Priority queue changed. Refresh its first page.')
        data=rows(c,"SELECT c.*,r.landmark_text,r.category,r.observed_at,r.received_at,r.config_revision FROM cases c JOIN reports r ON r.id=c.primary_report_id WHERE c.site_id=%s AND "+status_clause+" AND (%s::timestamptz IS NULL OR r.received_at>=%s) AND (%s::timestamptz IS NULL OR r.received_at<%s) AND r.received_at<=%s "+order_and_limit,(site_id,*status_args,start_at,start_at,end_at,end_at,as_of))
        if not bounded_default and len(data)>200:fail(422,'Priority calculation is bounded to 200 cases. Narrow the dates or case state.')
        ids=[item['id'] for item in data];report_ids=[item['primary_report_id'] for item in data]
        contexts=priority_contexts(c,data,as_of);tasks={case_id:[] for case_id in ids};media={rid:[] for rid in report_ids}
        for row in rows(c,'SELECT t.case_id,t.id,t.assignee_id,t.kind,t.status,t.due_at,u.display_name assignee_name FROM tasks t JOIN users u ON u.id=t.assignee_id WHERE t.case_id=ANY(%s::uuid[]) AND t.created_at<=%s ORDER BY t.case_id,t.created_at,t.id',(ids,as_of)):
            case_id=row.pop('case_id');tasks[case_id].append(row)
        for row in rows(c,'SELECT report_id,id,state,purpose,validated_at FROM media_assets WHERE report_id=ANY(%s::uuid[]) AND created_at<=%s ORDER BY report_id,created_at,id',(report_ids,as_of)):
            report_id=row.pop('report_id');media[report_id].append(row)
        revisions=sorted({item['config_revision'] for item in data if item['config_revision']!=1})
        configs={1:DEFAULT,**{row['version']:row['configuration'] for row in rows(c,'SELECT v.version,v.configuration FROM site_config_versions v JOIN site_config_publications p USING(site_id,version) WHERE v.site_id=%s AND v.version=ANY(%s::int[])',(site_id,revisions))}}
        for item in data:
            item['priority']=contexts[item['id']];item['tasks']=tasks[item['id']];item['media']=media[item['primary_report_id']]
            if item['config_revision'] not in configs:fail(422,'A saved configuration revision is not published. Refresh the queue.')
            cfg=configs[item['config_revision']];item['category_label']=next((choice['label'] for choice in cfg['categories'] if choice['code']==item['category']),item['category'])
        ranks={'inspect_first':0,'needs_review':1,'routine':2,'lower':3}
        data.sort(key=lambda x:(ranks[x['priority']['override_band'] or x['priority']['band']],0 if any(t['due_at']<as_of and t['status'] not in ('accepted','submitted') for t in x['tasks']) else 1,x['received_at'],str(x['id'])))
        # A write whose transaction began before as_of but committed after page 1 (a late report,
        # a priority review) carries a timestamp <= as_of, so the drift query cannot see it.
        # Compare the exact ranked order instead; it is deterministic for a fixed as_of.
        fingerprint=hashlib.sha256(json.dumps(safe(data),sort_keys=True,separators=(',',':')).encode()).hexdigest()
        if cursor and (not snapshot or not hmac.compare_digest(snapshot.encode(),fingerprint.encode())):fail(409,'Priority queue changed. Refresh its first page.')
        if cursor:
            index=next((i for i,x in enumerate(data) if x['id']==cursor),None)
            if index is None:fail(409,'Priority queue changed. Refresh its first page.')
            data=data[index+1:]
    return {**envelope(data[:20],request),'next_cursor':str(data[19]['id']) if len(data)>20 else None,'as_of':as_of.isoformat(),'snapshot':fingerprint,'refresh_policy':'Explicit refresh after case changes; as-of time frozen for up to five minutes.'}
