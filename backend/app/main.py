from .security import authorized_transaction
import hashlib,ipaddress,os,secrets,uuid,time,json
from datetime import datetime,timezone,timedelta,date
from pathlib import Path
from typing import Literal
from fastapi import FastAPI,Request,Response,Depends,HTTPException,Query
from fastapi.responses import JSONResponse,FileResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError,InvalidHashError
from psycopg.types.json import Jsonb
from .db import transaction,one,rows,ROOT
from . import supabase_auth
from .object_store import configured_store
from .models import Signup,PublicProfile,Login,Report,Review,InformationReply,Assign,Mitigation,Inspection,Action,Closure,Decision,Reopen,Media,Explain
from .security import actor,fail,ident,safe,digest,roles,operational,require,resource,can_case,can_report,can_media,event,lock_case,advance,command,command_replay,signed_url,verify_url,check_origin,native_origin,request_origin,LOCAL,require_capability,require_task,authorize_upload
from .permissions import OPERATIONAL_ROLES,ROLE_CAPABILITIES, ROLE_LABELS, TASK_ROLES, capabilities, permits, assigned_task, case_actions, task_actions, default_route
PRODUCTION=os.environ.get('SHIELD_DEPLOYMENT_ENV')=='production'
def information_requests_enabled():
    return LOCAL or os.environ.get('SHIELD_PILOT_INFORMATION_APPROVED')=='1'

app=FastAPI(title='SHIELD',version='0.1.0',docs_url=None if PRODUCTION else '/docs',redoc_url=None if PRODUCTION else '/redoc',openapi_url=None if PRODUCTION else '/openapi.json')
from .access import router as access_router
app.include_router(access_router)
from .invitations import router as invitation_router
from .configuration import router as configuration_router,configuration,validate_choice
app.include_router(invitation_router)
app.include_router(configuration_router)
from .sync import router as sync_router
app.include_router(sync_router)
from .corrections import router as correction_router,history as location_history
app.include_router(correction_router)
MEDIA=Path(os.environ.get('MEDIA_ROOT',ROOT/'.runtime/media'));MEDIA.mkdir(parents=True,exist_ok=True)
OBJECTS=configured_store(MEDIA)
ph=PasswordHasher();dummy=ph.hash(secrets.token_hex(16))
UPLOAD_CHUNK_BYTES=3*1024*1024
DEVICE_LIMIT=10
def envelope(x,request=None):return {'data':safe(x),'request_id':request.state.request_id if request else ident()}
@app.middleware('http')
async def security(request,call_next):
    request.state.request_id=ident()
    # App shell callers authenticate with the bearer token only: a cookie never counts for them.
    native=native_origin(request)
    if native:request.scope['headers']=[h for h in request.scope['headers'] if h[0]!=b'cookie']
    # Cross-origin access exists for the app shell alone and never with credentials; every other
    # origin gets no CORS answer, so the published site's cookies stay same-origin.
    if native and request.method=='OPTIONS' and request.headers.get('access-control-request-method'):
        response=Response(status_code=204,headers={'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE','Access-Control-Allow-Headers':'Authorization, Content-Type, X-CSRF-Token, Idempotency-Key','Access-Control-Max-Age':'600'})
    else:response=await call_next(request)
    if native:
        response.headers['Access-Control-Allow-Origin']=request_origin(request)
        response.headers.add_vary_header('Origin')
    response.headers.update({'X-Request-ID':request.state.request_id,'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin','X-Frame-Options':'DENY','Permissions-Policy':'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()'})
    if PRODUCTION:response.headers['Strict-Transport-Security']='max-age=31536000'
    if request.url.path.startswith('/api/'):response.headers['Cache-Control']='no-store'
    # Intentional for Bearer callers: the SPA authenticates API calls with Authorization, but browser-initiated
    # <img>/navigation loads of signed /media/*/bytes URLs cannot send headers and rely on this HttpOnly cookie.
    # Minting is limited to the session bootstrap and media download-URL responses.
    if not native and getattr(request.state,'supabase_token',None) and response.status_code==200 and (request.url.path=='/api/v1/session' or (request.url.path.startswith('/api/v1/media/') and request.url.path.endswith('/download'))):
        response.set_cookie('shield_supabase_session',request.state.supabase_token,httponly=True,secure=not LOCAL,samesite='strict',max_age=max(0,request.state.supabase_expires-int(time.time())),path='/')
    if request.url.path not in ['/docs','/redoc']:
        response.headers['Content-Security-Policy']=f"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org; connect-src 'self' {supabase_auth.SUPABASE_URL if supabase_auth.AUTH_MODE=='supabase' or supabase_auth.LOCAL_GOOGLE_ENABLED else ''}; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    print(json.dumps({'request_id':request.state.request_id,'method':request.method,'path':request.url.path,'status':response.status_code}),flush=True)
    return response
@app.exception_handler(HTTPException)
async def problem(request,exc):
    return JSONResponse({'type':'about:blank','title':'Request could not be completed','status':exc.status_code,'code':str(exc.status_code),'detail':exc.detail,'request_id':request.state.request_id},status_code=exc.status_code,media_type='application/problem+json')
@app.exception_handler(RequestValidationError)
async def invalid(request,exc):
    return JSONResponse({'type':'about:blank','title':'Check the entered fields','status':422,'detail':'Check required fields, permitted values and time/location.','field_errors':[{'field':'.'.join(map(str,e['loc'])),'message':e['msg']} for e in exc.errors()],'request_id':request.state.request_id},status_code=422,media_type='application/problem+json')
from .permissions import capabilities
from .extensions import router as extensions_router,feature_flags,date_bounds
from .geofencing import router as geofencing_router,evaluate_report_geofence,nearest_sensitive_for_report,site_geofence_summary
app.include_router(extensions_router)
app.include_router(geofencing_router)
from .telemetry import router as telemetry_router
app.include_router(telemetry_router)
from .local_google import router as local_google_router
app.include_router(local_google_router)
@app.get('/api/v1/health/live')
def live():return {'status':'alive'}
@app.get('/api/v1/health/ready')
def ready():
    with transaction() as c:one(c,'SELECT 1')
    return {'status':'ready','mode':'synthetic-demo','ai':'disabled'}
@app.post('/api/v1/internal/worker')
def scheduled_worker(request:Request):
    from .scheduled import run_jobs
    return run_jobs(request)
def parse_trusted_proxies(value):
    """Explicit proxy allow-list (IPs/CIDRs). Empty by default: X-Forwarded-For is never trusted implicitly."""
    return tuple(ipaddress.ip_network(item.strip(),strict=False) for item in value.split(',') if item.strip())
TRUSTED_PROXIES=parse_trusted_proxies(os.environ.get('SHIELD_TRUSTED_PROXIES',''))
def client_address(request,trusted_proxies=None):
    """Rate-limit address: the TCP peer, or the nearest untrusted X-Forwarded-For hop when the peer is a configured proxy.

    Without SHIELD_TRUSTED_PROXIES every client behind one proxy shares the proxy address, so the
    limit degrades to per-identifier keying instead of trusting client-supplied, spoofable headers.
    """
    networks=TRUSTED_PROXIES if trusted_proxies is None else trusted_proxies
    def parsed(value):
        try:return ipaddress.ip_address(value.strip())
        except ValueError:return None
    peer=request.client.host if request.client else 'unknown'
    peer_ip=parsed(peer)
    if peer_ip is None or not any(peer_ip in network for network in networks):return peer
    hops=[hop for header in request.headers.getlist('x-forwarded-for') for hop in header.split(',')]
    for hop in reversed(hops):
        address=parsed(hop)
        # A malformed hop appended by a trusted proxy is not attributable: keep the shared proxy key.
        if address is None:return peer
        if not any(address in network for network in networks):return str(address)
    return peer
@app.get('/api/v1/auth/config')
def auth_config(request:Request):return envelope(supabase_auth.public_config(),request)
def clear_session_cookies(response):
    for name in ('shield_session','shield_supabase_session'):
        response.delete_cookie(name,path='/',secure=not LOCAL,httponly=True,samesite='strict')

@app.get('/api/v1/session/status')
def session_status(request:Request,response:Response):
    try:
        actor(request)
    except HTTPException as error:
        if error.status_code not in (401,403):raise
        clear_session_cookies(response)
        return envelope({'authenticated':False},request)
    return envelope({'authenticated':True},request)
@app.post('/api/v1/session/login')
def login(body:Login,request:Request,response:Response):
    if supabase_auth.AUTH_MODE=='supabase':fail(404,'Use the configured Supabase sign-in provider.')
    check_origin(request)
    host=client_address(request)
    key=hashlib.sha256((host+body.identifier.lower()).encode()).hexdigest()
    with transaction() as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('login:'+key,))
        if one(c,"SELECT count(*) AS n FROM login_attempts WHERE key_hash=%s AND NOT successful AND occurred_at>now()-interval '10 minutes'",(key,))['n']>=20:fail(429,'Too many attempts. Wait ten minutes before trying again.')
        attempt=one(c,'INSERT INTO login_attempts(key_hash) VALUES(%s) RETURNING id',(key,))['id']
        u=one(c,'SELECT * FROM local_login_identity(%s)',(body.identifier.lower(),))
    try:valid=ph.verify(u['password_hash'] if u else dummy,body.password)
    except (VerifyMismatchError,InvalidHashError):valid=False
    if not valid or not u:fail(401,'Identifier or password is incorrect.')
    token=secrets.token_urlsafe(32);csrf=secrets.token_urlsafe(32)
    with transaction() as c:
        c.execute('UPDATE login_attempts SET successful=true WHERE id=%s',(attempt,))
        c.execute('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(%s,%s,%s,%s)',(hashlib.sha256(token.encode()).hexdigest(),u['id'],csrf,datetime.now(timezone.utc)+timedelta(hours=12)))
    response.set_cookie('shield_session',token,httponly=True,secure=not LOCAL,samesite='strict',max_age=43200,path='/')
    return envelope({'id':u['id'],'display_name':u['display_name'],'csrf_token':csrf},request)
def signup_limit(request):
    host=client_address(request)
    key=hashlib.sha256(('signup:'+host).encode()).hexdigest()
    with transaction() as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(key,))
        if one(c,"SELECT count(*) AS n FROM login_attempts WHERE key_hash=%s AND occurred_at>now()-interval '10 minutes'",(key,))['n']>=10:
            fail(429,'Too many signup attempts. Wait ten minutes before trying again.')
        c.execute('INSERT INTO login_attempts(key_hash) VALUES(%s)',(key,))

@app.post('/api/v1/session/signup',status_code=201)
def signup(body:Signup,request:Request,response:Response):
    if supabase_auth.AUTH_MODE=='supabase':fail(404,'Use the configured sign-up provider.')
    check_origin(request)
    signup_limit(request)
    from psycopg.errors import UniqueViolation
    password_hash=ph.hash(body.password)
    token=secrets.token_urlsafe(32);csrf=secrets.token_urlsafe(32)
    try:
        with transaction() as c:
            account=one(c,'SELECT register_public_account(%s,%s,%s) AS id',(body.identifier,body.display_name,password_hash))['id']
            c.execute('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(%s,%s,%s,%s)',(hashlib.sha256(token.encode()).hexdigest(),account,csrf,datetime.now(timezone.utc)+timedelta(hours=12)))
    except UniqueViolation:fail(409,'An account could not be created with this email. Try signing in instead.')
    response.set_cookie('shield_session',token,httponly=True,secure=not LOCAL,samesite='strict',max_age=43200,path='/')
    return envelope({'id':account,'csrf_token':csrf},request)

@app.post('/api/v1/session/register')
def register_public_profile(body:PublicProfile,request:Request):
    if supabase_auth.AUTH_MODE!='supabase':fail(404,'Use local sign-up.')
    check_origin(request)
    header=request.headers.get('authorization','')
    identity=supabase_auth.verified_identity(header[7:] if header.startswith('Bearer ') else '')
    from psycopg.errors import UniqueViolation,InsufficientPrivilege
    try:
        with transaction() as c:
            c.execute("SELECT set_config('request.jwt.claims',%s,true)",(json.dumps({'sub':str(identity['user_id']),'session_id':str(identity['session_id'])}),))
            account=one(c,'SELECT shield.register_public_account(%s,%s) AS id',(identity['user_id'],body.display_name.strip()))['id']
    except UniqueViolation:fail(409,'This account already exists or has a pending invitation. Sign in or accept your invitation.')
    except InsufficientPrivilege:fail(403,'Verify your email and sign in again before creating your dashboard.')
    return envelope({'id':account},request)

@app.get('/api/v1/session')
def session(request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        memberships=[]
        for m in u['memberships']:
            s=one(c,'SELECT name FROM sites WHERE id=%s AND active',(m['site_id'],))
            if s:memberships.append({**m,'site_name':s['name'],'features':feature_flags(c,m['site_id']),'capabilities':sorted(capabilities(u,m['site_id']))})
    return envelope({'id':u['id'],'identifier':u['identifier'],'display_name':u['display_name'],'memberships':memberships,'csrf_token':u['csrf'],'expires_in_policy_hours':12,'demo':True,'default_route':default_route(u)},request)
@app.post('/api/v1/session/logout')
def logout(request:Request,response:Response):
    check_origin(request)
    if supabase_auth.AUTH_MODE=='supabase':
        header=request.headers.get('authorization','')
        token=header[7:] if header.startswith('Bearer ') else request.cookies.get('shield_supabase_session','')
        try:
            identity=supabase_auth.verified_identity(token)
        except HTTPException as error:
            if error.status_code!=401:raise
        else:
            from .security import KEY
            expected=supabase_auth.csrf_for(identity['session_id'],KEY)
            if not secrets.compare_digest(request.headers.get('x-csrf-token',''),expected):fail(403,'Refresh the session before signing out.')
            supabase_auth.revoke_session(token)
    else:
        token_hash=hashlib.sha256(request.cookies.get('shield_session','').encode()).hexdigest()
        with transaction() as c:
            current=one(c,'SELECT csrf,expires_at FROM sessions WHERE token_hash=%s FOR UPDATE',(token_hash,))
            if current and current['expires_at']>datetime.now(timezone.utc):
                if not secrets.compare_digest(request.headers.get('x-csrf-token',''),current['csrf']):fail(403,'Refresh the session before signing out.')
                c.execute('UPDATE sessions SET expires_at=now() WHERE token_hash=%s',(token_hash,))
    clear_session_cookies(response)
    return envelope({'signed_out':True},request)
@app.get('/api/v1/bootstrap')
def bootstrap(site_id:uuid.UUID,request:Request,u=Depends(actor)):
    require_capability(u,site_id,'field.sync')
    with authorized_transaction(u) as c:cfg=configuration(c,site_id);flags=feature_flags(c,site_id);geo=site_geofence_summary(c,site_id)
    return envelope({'schema_version':1,'privacy_notice_version':'demo-1','site_id':site_id,'config_revision':cfg['version'],'configuration':cfg['configuration'],'geofence':geo,'expires_at':datetime.now(timezone.utc)+timedelta(hours=24),'categories':[x['code'] for x in cfg['configuration']['categories']],'action_types':[x['code'] for x in cfg['configuration']['action_types']],'optional_flags':{**flags,'public_landing':False}},request)
@app.get('/api/v1/devices')
def list_devices(request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        devices=rows(c,'SELECT id,created_at,revoked_at,revocation_reason FROM devices WHERE user_id=%s ORDER BY (revoked_at IS NOT NULL),created_at DESC,id DESC LIMIT 100',(u['id'],))
    return envelope({'devices':devices,'active_limit':DEVICE_LIMIT},request)

@app.post('/api/v1/devices',status_code=201)
def device(request:Request,u=Depends(actor)):
    if not any(permits(u,m['site_id'],'field.sync') for m in u['memberships']):fail(403,'An operational site role is required to enroll a field device.')
    with authorized_transaction(u) as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('devices:'+str(u['tenant_id'])+':'+str(u['id']),))
        def perform():
            if one(c,'SELECT count(*) AS n FROM devices WHERE user_id=%s AND revoked_at IS NULL',(u['id'],))['n']>=DEVICE_LIMIT:fail(409,'The active device limit is reached. Revoke an unused registration in Account security.')
            id=ident();c.execute('INSERT INTO devices(id,tenant_id,user_id) VALUES(%s,%s,%s)',(id,u['tenant_id'],u['id']))
            c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],u['id'],'device_registered',id,request.state.request_id))
            return {'device_id':id,'offline_hours':24}
        result=command(c,u,request,{},perform) if 'idempotency-key' in request.headers else perform()
    return envelope(result,request)

@app.post('/api/v1/devices/{device_id}/revoke')
def revoke_device(device_id:uuid.UUID,body:Explain,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('devices:'+str(u['tenant_id'])+':'+str(u['id']),))
        def perform():
            target=one(c,'SELECT * FROM devices WHERE id=%s AND user_id=%s FOR UPDATE',(device_id,u['id']))
            if not target:fail(404,'Device registration is not available for this account.')
            if target['revoked_at'] is None:
                c.execute('UPDATE devices SET revoked_at=now(),revoked_by=%s,revocation_reason=%s WHERE id=%s',(u['id'],body.reason,device_id))
                c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],u['id'],'device_revoked',device_id,request.state.request_id))
            return {'device_id':device_id,'revoked':True}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)

def report_view(c,u,r):
    case=one(c,'SELECT * FROM cases WHERE primary_report_id=%s',(r['id'],))
    is_reviewer=permits(u,r['site_id'],'case.review')
    nearest_sensitive=None
    if r['location'] is not None:
        point=one(c,'SELECT ST_X(location::geometry) AS longitude,ST_Y(location::geometry) AS latitude FROM reports WHERE id=%s',(r['id'],))
        live_geo=evaluate_report_geofence(c,r['site_id'],point['longitude'],point['latitude'])
        r={**r,'location':point,'geofence_status':live_geo['geofence_status'],'boundary_distance_m':live_geo['boundary_distance_m']}
        if is_reviewer:
            r={**r,'nearest_sensitive_id':live_geo['nearest_sensitive_id'],'nearest_sensitive_m':live_geo['nearest_sensitive_m']}
            nearest_sensitive=nearest_sensitive_for_report(c,r['site_id'],point['longitude'],point['latitude'])
    else:
        r={**r,'geofence_status':'landmark_only'}
    media=rows(c,'SELECT id,purpose,state,rejection_reason,task_id FROM media_assets WHERE report_id=%s ORDER BY created_at',(r['id'],))
    if not is_reviewer:
        media=[m for m in media if m['purpose']=='source' or (m['task_id'] and assigned_task(u,resource(c,'tasks',m['task_id'])))]
    media=[{k:v for k,v in m.items() if k!='task_id'} for m in media]
    # Resident-readable history contains no actor identities, task instructions or staff notes.
    timeline=rows(c,'SELECT event_type,occurred_at,version FROM case_events WHERE case_id=%s ORDER BY version LIMIT 200',(case['id'],))
    hidden={'payload_hash','tenant_id','reporter_id'}
    if not is_reviewer:
        hidden.update({'nearest_sensitive_id','nearest_sensitive_m'})
    return {**{k:v for k,v in r.items() if k not in hidden},'case_id':case['id'],'case_status':case['status'],'disposition':case['disposition'],'media':media,'timeline':timeline,'nearest_sensitive':nearest_sensitive,'ai_status':'disabled','location_corrections':location_history(c,r['id'],10,include_reason=is_reviewer),'information_request':information_request_view(c,u,r,case,is_reviewer)}
def information_request_view(c,u,r,case,is_reviewer):
    # Only the original reporter and site reviewers see the question/reply. Staff identities stay hidden.
    if not is_reviewer and r['reporter_id']!=u['id']:return None
    x=one(c,'SELECT id,question,asked_at,status,reply,replied_at,closed_at FROM information_requests WHERE case_id=%s ORDER BY asked_at DESC,id DESC LIMIT 1',(case['id'],))
    if not x:return None
    x['can_reply']=bool(x['status']=='open' and case['status']=='needs_information' and r['reporter_id']==u['id'] and operational(u,r['site_id']))
    x['case_version']=case['version']
    return x
@app.post('/api/v1/reports',status_code=201)
def create(body:Report,request:Request,u=Depends(actor)):
    require_capability(u,body.site_id,'report.create')
    # Hash the input exactly as the client sent it, so a retry still replays after a new
    # configuration revision is published. The resolved revision is stored on the row.
    payload=body.model_dump(mode='json')
    if body.config_revision is None:payload.pop('config_revision',None)
    with authorized_transaction(u) as c:
        def perform():
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(str(u['tenant_id'])+str(body.client_report_id),))
            old=one(c,'SELECT * FROM reports WHERE client_report_id=%s',(body.client_report_id,))
            if old:
                if old['reporter_id']!=u['id'] or old['payload_hash']!=digest(payload):fail(409,'Report ID already used for different source input.')
                v=report_view(c,u,old);return {'report_id':old['id'],'case_id':v['case_id'],'received_at':old['received_at'],'version':old['version'],'case_status':v['case_status']}
            # Validate only new reports; a replay keeps the revision it was accepted under.
            revision=body.config_revision
            if revision is None:
                # Clients predating revision snapshots may still have canonical M0
                # observations queued. Preserve their original approved choice if a
                # later publication removed it; arbitrary codes still fail validation.
                current=configuration(c,body.site_id)
                if body.category not in {choice['code'] for choice in current['configuration']['categories']} and body.category in {choice['code'] for choice in configuration(c,body.site_id,1)['configuration']['categories']}:revision=1
            resolved_revision=validate_choice(c,body.site_id,'categories',body.category,revision)
            if body.device_id:
                d=resource(c,'devices',body.device_id)
                if d['user_id']!=u['id'] or d['revoked_at']:fail(403,'Device not authorized.')
            rid,cid=ident(),ident();loc=body.location
            geo=evaluate_report_geofence(c,body.site_id,loc.longitude if loc else None,loc.latitude if loc else None)
            c.execute('INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,description,landmark_text,location,location_source,accuracy_m,observed_at,schema_version,privacy_notice_version,config_revision,geofence_status,boundary_distance_m,nearest_sensitive_id,nearest_sensitive_m) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,CASE WHEN %s::float IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography END,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(rid,u['tenant_id'],body.site_id,u['id'],body.client_report_id,digest(payload),body.category,body.description,body.landmark_text,loc.longitude if loc else None,loc.longitude if loc else None,loc.latitude if loc else None,loc.source if loc else 'landmark',loc.accuracy_m if loc else None,body.observed_at,body.schema_version,body.privacy_notice_version,resolved_revision,geo['geofence_status'],geo['boundary_distance_m'],geo['nearest_sensitive_id'],geo['nearest_sensitive_m']))
            c.execute('INSERT INTO cases(id,tenant_id,site_id,primary_report_id) VALUES(%s,%s,%s,%s)',(cid,u['tenant_id'],body.site_id,rid))
            case=resource(c,'cases',cid);event(c,u,case,'report_received',{'category':body.category,'geofence_status':geo['geofence_status']})
            return {'report_id':rid,'case_id':cid,'received_at':resource(c,'reports',rid)['received_at'],'version':1,'case_status':'received','media_status':'none_registered','geofence_status':geo['geofence_status'],'boundary_distance_m':geo['boundary_distance_m']}
        result=command(c,u,request,payload,perform)
    return envelope(result,request)
@app.get('/api/v1/reports')
def own(request:Request,mine:bool=True,client_report_id:uuid.UUID|None=None,cursor:str|None=None,u=Depends(actor)):
    if not mine:fail(403,'Own-report lookup is required.')
    unsupported=set(request.query_params)-{'mine','client_report_id','cursor'}
    if unsupported:fail(422,'Unsupported lookup filter: '+', '.join(sorted(unsupported))+'.')
    try:
        offset=int(cursor or '0')
        if not 0<=offset<=10000:raise ValueError
    except ValueError:fail(400,'Invalid cursor.')
    permitted_sites=[m['site_id'] for m in u['memberships'] if operational(u,m['site_id'])]
    if not permitted_sites:
        return {**envelope([],request),'next_cursor':None}
    with authorized_transaction(u) as c:
        rs=rows(c,'SELECT * FROM reports WHERE reporter_id=%s AND site_id=ANY(%s::uuid[]) AND (%s::uuid IS NULL OR client_report_id=%s) ORDER BY received_at DESC,id DESC LIMIT 21 OFFSET %s',(u['id'],permitted_sites,client_report_id,client_report_id,offset))
        result=[report_view(c,u,r) for r in rs[:20]]
    return {**envelope(result,request),'next_cursor':str(offset+20) if len(rs)>20 else None}
@app.get('/api/v1/reports/{report_id}')
def report_get(report_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        r=resource(c,'reports',report_id);can_report(c,u,r);result=report_view(c,u,r)
    return envelope(result,request)

@app.get('/api/v1/cases')
def cases(request:Request,site_id:uuid.UUID,status:str|None=None,received_from:date|None=None,received_to:date|None=None,tz:str|None=Query(default=None,max_length=64),cursor:uuid.UUID|None=None,u=Depends(actor)):
    require_capability(u,site_id,'case.review')
    start_at,end_at=date_bounds(received_from,received_to,tz)
    with authorized_transaction(u) as c:
        anchor=None
        if cursor:
            anchor=one(c,"SELECT CASE WHEN c.status IN ('received','under_review') THEN 0 ELSE 1 END AS band,r.received_at,c.id FROM cases c JOIN reports r ON r.id=c.primary_report_id WHERE c.id=%s AND c.site_id=%s",(cursor,site_id))
            if not anchor:fail(400,'Queue cursor is outside this site. Refresh its first page.')
        # 'active' excludes terminal states; dates are local calendar days as half-open timestamptz ranges.
        if status=='all':status=None
        if status=='active':
            where="c.site_id=%s AND c.status NOT IN ('closed','unsupported')"
            args=[site_id]
        else:
            where="c.site_id=%s AND (%s::text IS NULL OR c.status=%s)"
            args=[site_id,status,status]
        where+=" AND (%s::timestamptz IS NULL OR r.received_at>=%s) AND (%s::timestamptz IS NULL OR r.received_at<%s)"
        args.extend([start_at,start_at,end_at,end_at])
        if anchor:
            where+=" AND (CASE WHEN c.status IN ('received','under_review') THEN 0 ELSE 1 END,r.received_at,c.id)>(%s,%s,%s)"
            args.extend([anchor['band'],anchor['received_at'],anchor['id']])
        rs=rows(c,"SELECT c.id,c.status,c.version,r.landmark_text,r.category,r.observed_at,r.received_at,r.config_revision FROM cases c JOIN reports r ON r.id=c.primary_report_id WHERE "+where+" ORDER BY CASE WHEN c.status IN ('received','under_review') THEN 0 ELSE 1 END,r.received_at,c.id LIMIT 21",args)
        result=[]
        for x in rs[:20]:
            policy=configuration(c,site_id,x['config_revision'])['configuration'];x['category_label']=next((i['label'] for i in policy['categories'] if i['code']==x['category']),x['category'])
            x['media']=rows(c,'SELECT m.id,m.state,m.purpose FROM media_assets m JOIN cases ca ON ca.primary_report_id=m.report_id WHERE ca.id=%s',(x['id'],))
            x['tasks']=rows(c,'SELECT t.id,t.assignee_id,t.kind,t.status,t.due_at,u.display_name AS assignee_name FROM tasks t JOIN users u ON u.id=t.assignee_id WHERE t.case_id=%s ORDER BY t.created_at',(x['id'],));result.append(x)
    return {**envelope(result,request),'next_cursor':str(rs[19]['id']) if len(rs)>20 else None, 'refresh_policy':'Bounded keyset pages; refresh when states change'}
@app.get('/api/v1/cases/{case_id}')
def case_get(case_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        x=resource(c,'cases',case_id);require_capability(u,x['site_id'],'case.review');r=resource(c,'reports',x['primary_report_id'])
        x['report']=report_view(c,u,r);x['events']=rows(c,'SELECT event_type,payload,version,occurred_at FROM case_events WHERE case_id=%s ORDER BY version',(case_id,))
        x['tasks']=rows(c,'SELECT t.*,u.display_name AS assignee_name FROM tasks t JOIN users u ON u.id=t.assignee_id WHERE t.case_id=%s ORDER BY t.created_at',(case_id,));x['results']=rows(c,'SELECT id,kind,payload,actor_id,task_id,visit_accuracy_m,visit_distance_m,ST_X(visit_location::geometry) AS visit_longitude,ST_Y(visit_location::geometry) AS visit_latitude FROM results WHERE case_id=%s ORDER BY created_at',(case_id,))
        x['assignees']=rows(c,"SELECT u.id,u.display_name,m.role FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.site_id=%s AND m.active AND u.active AND m.role IN ('inspector','contractor')",(x['site_id'],))
        x['information_requests_enabled']=information_requests_enabled()
        x['information_requests']=rows(c,'SELECT id,question,asked_at,status,reply,replied_at,closed_at FROM information_requests WHERE case_id=%s ORDER BY asked_at,id',(case_id,))
        x['reply_awaiting_review']=x['status']=='under_review' and reply_awaiting_review(c,x['id'])
        x['allowed_actions']=case_actions(u,x)
        x['configuration']=configuration(c,x['site_id'])
        x['geofence']=site_geofence_summary(c,x['site_id'])
    return envelope(x,request)

def case_command(id,body,request,u,run):
    with authorized_transaction(u) as c:
        x=resource(c,'cases',id);require_capability(u,x['site_id'],'case.review')
        def perform():
            case=lock_case(c,id,body.expected_version)
            return run(c,case)
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)
def reply_awaiting_review(c,case_id):
    # A reviewed case is reviewable again only after a reporter answers a question or the case is reopened.
    # case_events is UNIQUE(case_id,version) and every event takes the case's incremented version, so a reopen never shares a review's version.
    return one(c,"SELECT EXISTS(SELECT 1 FROM information_requests q WHERE q.case_id=%s AND q.status='answered' AND q.replied_at>COALESCE((SELECT max(e.occurred_at) FROM case_events e WHERE e.case_id=%s AND e.event_type='review_recorded'),'-infinity'::timestamptz)) OR EXISTS(SELECT 1 FROM case_events o WHERE o.case_id=%s AND o.event_type='case_reopened' AND o.version>COALESCE((SELECT max(e.version) FROM case_events e WHERE e.case_id=%s AND e.event_type='review_recorded'),0)) AS waiting",(case_id,case_id,case_id,case_id))['waiting']
def case_result(case):return {'case_id':case['id'],'case_version':case['version'],'status':case['status']}
@app.post('/api/v1/cases/{case_id}/review')
def review(case_id:uuid.UUID,body:Review,request:Request,u=Depends(actor)):
    def run(c,x):
        if x['status'] not in ['received','under_review','needs_information'] or (x['status']=='under_review' and not reply_awaiting_review(c,x['id'])):fail(409,'Case is not awaiting review.')
        if body.decision=='needs_information':
            if not information_requests_enabled():fail(403,'Pilot policy approval is required before requesting reporter information.')
            if x['status']=='needs_information':fail(409,'A question is already waiting for the reporter. Record a review decision or wait for the reply.')
            reporter=one(c,'SELECT u.id FROM reports r JOIN users u ON u.id=r.reporter_id JOIN memberships m ON m.user_id=u.id AND m.site_id=r.site_id WHERE r.id=%s AND u.active AND m.active AND m.role=ANY(%s) LIMIT 1',(x['primary_report_id'],list(OPERATIONAL_ROLES)))
            if not reporter:fail(422,'The original reporter no longer has active access, so nobody can answer. Record a review decision instead.')
        else:
            c.execute("UPDATE information_requests SET status='withdrawn',closed_at=now() WHERE case_id=%s AND status='open'",(x['id'],))
        status={'unsupported':'unsupported','needs_information':'needs_information'}.get(body.decision,'under_review')
        advance(c,x,status,visual_relevance=body.visual_relevance,disposition=body.note if body.decision=='unsupported' else None,closure_outcome=None)
        result=case_result(x)
        if body.decision=='needs_information':
            rid=ident();c.execute('INSERT INTO information_requests(id,tenant_id,site_id,case_id,question,asked_by) VALUES(%s,%s,%s,%s,%s,%s)',(rid,u['tenant_id'],x['site_id'],x['id'],body.question_for_reporter,u['id']))
            result['information_request_id']=rid
        event(c,u,x,'review_recorded',body.model_dump());return result
    return case_command(case_id,body,request,u,run)
@app.post('/api/v1/reports/{report_id}/information-replies')
def information_reply(report_id:uuid.UUID,body:InformationReply,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        r=resource(c,'reports',report_id)
        if r['reporter_id']!=u['id'] or not operational(u,r['site_id']):fail(404,'This record is not available in your scope.')
        def perform():
            x=one(c,'SELECT * FROM cases WHERE primary_report_id=%s FOR UPDATE',(report_id,))
            q=one(c,'SELECT * FROM information_requests WHERE id=%s AND case_id=%s FOR UPDATE',(body.request_id,x['id']))
            if not q:fail(404,'This question is not available.')
            if q['status']!='open' or x['status']!='needs_information':fail(409,'This question was already answered or closed by the reviewer. Refresh your report.')
            if x['version']!=body.expected_version:fail(409,'A newer case version exists. Refresh your report and send again.')
            c.execute("UPDATE information_requests SET status='answered',reply=%s,replied_by=%s,replied_at=now(),closed_at=now() WHERE id=%s",(body.reply,u['id'],q['id']))
            advance(c,x,'under_review');event(c,u,x,'information_reply_received',{'request_id':q['id']})
            return {**case_result(x),'request_id':q['id'],'request_status':'answered'}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(result,request)
def new_task(c,u,x,body,kind):
    cfg=configuration(c,x['site_id'])
    if kind=='mitigation':validate_choice(c,x['site_id'],'action_types',body.action_type,cfg['version'])
    who=one(c,'SELECT u.id FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=%s AND m.site_id=%s AND u.active AND m.active AND m.role=ANY(%s)',(body.assignee_id,x['site_id'],list(TASK_ROLES[kind])))
    if not who:fail(422,'Choose an active authorized assignee for this site and task kind.')
    now=datetime.now(timezone.utc)
    sla_key='inspection_due_hours' if kind=='inspection' else 'mitigation_due_hours'
    max_hours=cfg['configuration'].get(sla_key,24 if kind=='inspection' else 48)
    due_at=body.due_at if body.due_at is not None else now+timedelta(hours=max_hours)
    if not due_at.tzinfo:fail(422,'Due time must include its timezone.')
    if due_at>now+timedelta(hours=max_hours):fail(422,f'Due time cannot exceed the configured {max_hours}-hour SLA.')
    if due_at<=now:fail(422,'Due time must be in the future.')
    # One active task per case: a new assignment retires unfinished tasks from earlier cycles.
    c.execute("UPDATE tasks SET status='blocked',version=version+1 WHERE case_id=%s AND status IN ('assigned','in_progress','rework')",(x['id'],))
    tid=ident();c.execute('INSERT INTO tasks(id,tenant_id,site_id,case_id,assignee_id,kind,due_at,instructions,action_type) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',(tid,u['tenant_id'],x['site_id'],x['id'],body.assignee_id,kind,due_at,body.instructions,getattr(body,'action_type',None)))
    advance(c,x,'assigned' if kind=='inspection' else 'mitigation_pending',closure_outcome=None,disposition=None);event(c,u,x,kind+'_assigned',{'task_id':tid,'assignee_id':body.assignee_id,'due_at':due_at})
    return {**case_result(x),'task_id':tid,'task_version':1,'kind':kind}
@app.post('/api/v1/cases/{case_id}/assign')
def assign(case_id:uuid.UUID,body:Assign,request:Request,u=Depends(actor)):
    def run(c,x):
        if x['status']!='under_review':fail(409,'Review this case before assigning an inspection.')
        return new_task(c,u,x,body,'inspection')
    return case_command(case_id,body,request,u,run)
@app.post('/api/v1/cases/{case_id}/mitigation-tasks')
def mitigation(case_id:uuid.UUID,body:Mitigation,request:Request,u=Depends(actor)):
    def run(c,x):
        if x['status']!='inspected':fail(409,'An inspected case is required for mitigation assignment.')
        return new_task(c,u,x,body,'mitigation')
    return case_command(case_id,body,request,u,run)
@app.get('/api/v1/tasks')
def tasks(request:Request,mine:bool=True,u=Depends(actor)):
    if not mine:fail(403,'Only your assigned tasks are available here.')
    with authorized_transaction(u) as c:
        rs=rows(c,"SELECT t.*,COALESCE(d.name,r.landmark_text) landmark_text,COALESCE(r.category,'sensor_maintenance') category,c.version AS case_version,c.primary_report_id FROM tasks t LEFT JOIN cases c ON c.id=t.case_id LEFT JOIN reports r ON r.id=c.primary_report_id LEFT JOIN sensor_devices d ON d.id=t.sensor_device_id WHERE t.assignee_id=%s AND t.status!='blocked' ORDER BY CASE WHEN t.status IN ('submitted','accepted') THEN 1 ELSE 0 END,t.due_at,t.id LIMIT 100",(u['id'],))
        rs=[x for x in rs if assigned_task(u,x)]
    return envelope(rs,request)
@app.get('/api/v1/tasks/{task_id}')
def task_get(task_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        t=resource(c,'tasks',task_id)
        if t['kind']=='maintenance':
            if not assigned_task(u,t) and not permits(u,t['site_id'],'access.manage'):fail(404,'Task not available.')
            sensor=resource(c,'sensor_devices',t['sensor_device_id'])
            t.update(landmark_text=sensor['name'],media=[],allowed_actions=task_actions(u,t,None))
            return envelope(t,request)
        if not assigned_task(u,t) and not permits(u,t['site_id'],'case.review'):fail(404,'Task not available.')
        ca=resource(c,'cases',t['case_id']);r=resource(c,'reports',ca['primary_report_id'])
        t.update(case_version=ca['version'],case_status=ca['status'],primary_report_id=r['id'],landmark_text=r['landmark_text'])
        t['media']=rows(c,'SELECT id,state,purpose,rejection_reason FROM media_assets WHERE task_id=%s',(task_id,))
        t['allowed_actions']=task_actions(u,t,ca)
    return envelope(t,request)
def validate_evidence(c,u,case,task,ids):
    for id in ids:
        m=resource(c,'media_assets',id)
        if m['report_id']!=case['primary_report_id'] or m['task_id']!=task['id'] or m['state']!='ready':fail(422,'Evidence must be ready and belong to this task and case.')

def result_command(task_id,body,request,u,kind):
    with authorized_transaction(u) as c:
        t=resource(c,'tasks',task_id)
        require_task(u,t)
        def perform():
            ca=one(c,'SELECT * FROM cases WHERE id=%s FOR UPDATE',(t['case_id'],))
            task=one(c,'SELECT * FROM tasks WHERE id=%s FOR UPDATE',(task_id,))
            if task['kind']!=('inspection' if kind=='inspection' else 'mitigation') or task['version']!=body.expected_version or task['status'] not in ['assigned','rework','in_progress']:fail(409,'Task changed or already submitted. Preserve intent and refresh.')
            if ca['status']!=('assigned' if kind=='inspection' else 'mitigation_pending'):fail(409,'Case no longer permits this result.')
            validate_evidence(c,u,ca,task,body.evidence_media_ids)
            when=body.visited_at if kind=='inspection' else body.occurred_at
            if not when.tzinfo or when>datetime.now(timezone.utc)+timedelta(minutes=10):fail(422,'Check the result time and timezone.')
            if kind=='action' and body.action_type!=task['action_type']:fail(422,'Use the action type approved for this task.')
            rid=ident();data=body.model_dump(mode='json',exclude_none=True);vloc=body.location;visit_dist=None
            if vloc is not None:
                drow=one(c,'SELECT CASE WHEN location IS NULL THEN NULL ELSE round(ST_Distance(location,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography)::numeric,1)::float END AS d FROM reports WHERE id=%s',(vloc.longitude,vloc.latitude,ca['primary_report_id']))
                visit_dist=drow['d'] if drow else None
            c.execute('INSERT INTO results(id,tenant_id,case_id,task_id,actor_id,kind,payload,visit_location,visit_accuracy_m,visit_distance_m) VALUES(%s,%s,%s,%s,%s,%s,%s,CASE WHEN %s::float IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography END,%s,%s)',(rid,u['tenant_id'],ca['id'],task_id,u['id'],kind,Jsonb(data),vloc.longitude if vloc else None,vloc.longitude if vloc else None,vloc.latitude if vloc else None,vloc.accuracy_m if vloc else None,visit_dist))
            for mid in body.evidence_media_ids:c.execute('INSERT INTO evidence_links(tenant_id,result_id,media_id) VALUES(%s,%s,%s)',(u['tenant_id'],rid,mid))
            c.execute("UPDATE tasks SET status='submitted',version=version+1 WHERE id=%s",(task_id,))
            advance(c,ca,'inspected' if kind=='inspection' else 'mitigation_pending',proof_actor_id=u['id'],closure_outcome=None,disposition=None)
            event(c,u,ca,kind+'_recorded',{'record_id':rid,'visit_distance_m':visit_dist,**data});return {**case_result(ca),'record_id':rid,'task_version':task['version']+1,'visit_distance_m':visit_dist}
        out=command(c,u,request,body.model_dump(mode='json',exclude_none=True),perform)
    return envelope(out,request)
@app.post('/api/v1/tasks/{task_id}/inspections',status_code=201)
def inspection(task_id:uuid.UUID,body:Inspection,request:Request,u=Depends(actor)):return result_command(task_id,body,request,u,'inspection')
@app.post('/api/v1/tasks/{task_id}/actions',status_code=201)
def action(task_id:uuid.UUID,body:Action,request:Request,u=Depends(actor)):return result_command(task_id,body,request,u,'action')
@app.post('/api/v1/cases/{case_id}/closure-requests')
def closure_request(case_id:uuid.UUID,body:Closure,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        ca=resource(c,'cases',case_id);require(u,ca['site_id'],{'inspector','contractor','reviewer'})
        def perform():
            x=lock_case(c,case_id,body.expected_version)
            result=one(c,'SELECT * FROM results WHERE case_id=%s ORDER BY created_at DESC,id DESC LIMIT 1',(case_id,))
            if not result or result['actor_id']!=u['id'] or x['status'] not in ['inspected','mitigation_pending']:fail(409,'Only the actor of an accepted result can request its review.')
            isaction=result['kind']=='action'
            if isaction!=(body.outcome=='action_recorded'):fail(422,'Outcome must match the recorded work.')
            if not isaction and (result['payload']['finding'] not in ['not_observed_during_visit','referred','wrong_location'] or body.outcome!=result['payload']['finding']):fail(422,'This finding requires further inspection/mitigation, not this closure.')
            t=resource(c,'tasks',result['task_id']);require_task(u,t);validate_evidence(c,u,x,t,body.evidence_media_ids)
            if isaction and not body.evidence_media_ids and not (body.exception_reason or '').strip():fail(422,'Ready action proof or a reason for independent exception review is required.')
            # Do not allow a pending proof claim to bypass readiness with an unrelated image.
            if isaction and body.evidence_media_ids and not set(map(str,body.evidence_media_ids)).issubset(set(result['payload']['evidence_media_ids'])):fail(422,'Proof must be linked to the accepted action result.')
            advance(c,x,'closure_review',closure_outcome=body.outcome,disposition=body.note,proof_actor_id=u['id']);event(c,u,x,'closure_requested',body.model_dump());return case_result(x)
        out=command(c,u,request,body.model_dump(mode='json'),perform)
    return envelope(out,request)
@app.post('/api/v1/cases/{case_id}/closure-decision')
def close(case_id:uuid.UUID,body:Decision,request:Request,u=Depends(actor)):
    def run(c,x):
        if x['status']!='closure_review':fail(409,'Case is not awaiting independent closure review.')
        if x['proof_actor_id']==u['id']:fail(403,'You cannot approve or review your own proof, even with several roles.')
        # Decide only the task whose result is under review, never every historical submitted task.
        target=one(c,'SELECT task_id FROM results WHERE case_id=%s ORDER BY created_at DESC,id DESC LIMIT 1',(case_id,))
        if not target:fail(409,'No submitted task result is available for closure review.')
        task=one(c,'SELECT status FROM tasks WHERE id=%s FOR UPDATE',(target['task_id'],))
        # Advancing the case without deciding its reviewed task would leave the two out of step.
        if not task or task['status']!='submitted':fail(409,'The reviewed task is no longer awaiting a decision. Refresh the case.')
        status='closed' if body.decision=='approve' else ('mitigation_pending' if x['closure_outcome']=='action_recorded' else 'assigned')
        if body.decision=='request_rework':c.execute("UPDATE tasks SET status='rework',version=version+1 WHERE id=%s AND status='submitted'",(target['task_id'],))
        else:c.execute("UPDATE tasks SET status='accepted',version=version+1 WHERE id=%s AND status='submitted'",(target['task_id'],))
        advance(c,x,status,disposition=body.reason);event(c,u,x,'closure_'+body.decision,body.model_dump());return case_result(x)
    return case_command(case_id,body,request,u,run)
@app.post('/api/v1/cases/{case_id}/reopen')
def reopen(case_id:uuid.UUID,body:Reopen,request:Request,u=Depends(actor)):
    def run(c,x):
        if x['status'] not in ['closed','unsupported']:fail(409,'Only a disposed case can be reopened.')
        # Retire the previous cycle's unaccepted tasks so a new assignment is unambiguous.
        c.execute("UPDATE tasks SET status='blocked',version=version+1 WHERE case_id=%s AND status NOT IN ('accepted','blocked')",(case_id,))
        advance(c,x,'under_review',disposition=body.reason,proof_actor_id=None,closure_outcome=None);event(c,u,x,'case_reopened',body.model_dump());return case_result(x)
    return case_command(case_id,body,request,u,run)

@app.post('/api/v1/reports/{report_id}/media',status_code=201)
def reserve(report_id:uuid.UUID,body:Media,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        r=resource(c,'reports',report_id)
        if body.purpose=='source':
            if r['reporter_id']!=u['id'] and 'reviewer' not in roles(u,r['site_id']):fail(403,'Source upload is not permitted.')
            require_capability(u,r['site_id'],'report.create')
        else:
            t=resource(c,'tasks',body.task_id);ca=resource(c,'cases',t['case_id'])
            if ca['primary_report_id']!=report_id or t['kind']!=('inspection' if body.purpose=='inspection_evidence' else 'mitigation') or t['assignee_id']!=u['id']:fail(403,'Proof must match your assigned task and case.')
            require_task(u,t)
        def perform():
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(str(u['tenant_id'])+str(body.client_media_id)+'media-id',))
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(str(report_id)+'media',))
            old=one(c,'SELECT * FROM media_assets WHERE client_media_id=%s',(body.client_media_id,))
            if old:
                if str(old['report_id'])!=str(report_id) or old['uploader_id']!=u['id'] or old['purpose']!=body.purpose or old['task_id']!=body.task_id or old['size_bytes']!=body.size_bytes or old['mime']!=body.mime or old['claimed_sha256']!=body.sha256:fail(409,'Media ID already used for different input.')
                return {'media_id':old['id']}
            n=one(c,"SELECT count(*) AS n FROM media_assets WHERE report_id=%s AND purpose=%s AND state NOT IN ('rejected','expired') AND (%s::uuid IS NULL OR task_id=%s)",(report_id,body.purpose,body.task_id,body.task_id))['n']
            if n>=3:fail(422,'Maximum three active images per report or task.')
            mid=ident();c.execute('INSERT INTO media_assets(id,tenant_id,report_id,client_media_id,uploader_id,purpose,task_id,mime,size_bytes,claimed_sha256) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(mid,u['tenant_id'],report_id,body.client_media_id,u['id'],body.purpose,body.task_id,body.mime,body.size_bytes,body.sha256));return {'media_id':mid}
        out=command(c,u,request,body.model_dump(mode='json'),perform);m=resource(c,'media_assets',out['media_id'])
        out={**out,'upload_url':signed_url(m,u,'upload'),'expires_in':300,'state':m['state'],'upload_chunk_bytes':UPLOAD_CHUNK_BYTES}
    return envelope(out,request)
@app.put('/api/v1/media/{media_id}/bytes')
async def upload(media_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        m=resource(c,'media_assets',media_id);verify_url(request,m,u,'upload')
        authorize_upload(c,u,m)
        if m['state'] not in ['reserved','uploading']:fail(409,'This upload was already finalized.')
    offset=request.query_params.get('chunk_offset')
    if offset is not None:
        try:offset=int(offset)
        except ValueError:fail(422,'Invalid upload chunk offset.')
        if offset not in (0,UPLOAD_CHUNK_BYTES) or offset>=m['size_bytes']:fail(422,'Invalid upload chunk offset.')
    key=ident()+'.upload';data=bytearray();linked=False;stored=False
    from starlette.concurrency import run_in_threadpool
    try:
        async for chunk in request.stream():
            if len(data)+len(chunk)>(UPLOAD_CHUNK_BYTES if offset is not None else 5242880):fail(413,'Upload chunk exceeds the permitted size.')
            data.extend(chunk)
        if offset is not None:
            expected=min(UPLOAD_CHUNK_BYTES,m['size_bytes']-offset)
            if len(data)!=expected:fail(422,'Upload chunk size does not match the reservation.')
            if m['state']=='uploading' and m['object_key']:
                recorded=await run_in_threadpool(OBJECTS.read,m['object_key'])
                selected=recorded[offset:offset+expected]
                if len(recorded)!=m['size_bytes'] or not secrets.compare_digest(hashlib.sha256(selected).digest(),hashlib.sha256(data).digest()):
                    fail(409,'This upload already contains different bytes. Replace the photo.')
                return envelope({'uploaded':True,'media_id':media_id},request)
            part_key=str(media_id)+'-part-'+str(offset)+'.upload'
            present=await run_in_threadpool(OBJECTS.exists,part_key)
            if not present:
                try:await run_in_threadpool(OBJECTS.write,part_key,bytes(data),m['mime'])
                except OSError:
                    # Another identical attempt may have won an immutable write.
                    if not await run_in_threadpool(OBJECTS.exists,part_key):raise
            previous=await run_in_threadpool(OBJECTS.read,part_key)
            if not secrets.compare_digest(hashlib.sha256(previous).digest(),hashlib.sha256(data).digest()):fail(409,'That chunk already contains different bytes. Replace the photo.')
            if offset+len(data)<m['size_bytes']:
                return envelope({'uploaded':False,'media_id':media_id,'next_offset':offset+len(data)},request)
            parts=[]
            for start in range(0,m['size_bytes'],UPLOAD_CHUNK_BYTES):
                selected_part=str(media_id)+'-part-'+str(start)+'.upload'
                if not await run_in_threadpool(OBJECTS.exists,selected_part):fail(422,'Incomplete upload chunks. Retry the saved photo.')
                part=await run_in_threadpool(OBJECTS.read,selected_part)
                if len(part)!=min(UPLOAD_CHUNK_BYTES,m['size_bytes']-start):fail(422,'Incomplete upload chunks. Retry the saved photo.')
                parts.append(part)
            data=bytearray(b''.join(parts))
        if len(data)!=m['size_bytes']:fail(422,'Uploaded size does not match the reservation.')
        if m['state']=='uploading' and m['object_key']:
            recorded=await run_in_threadpool(OBJECTS.read,m['object_key'])
            if not secrets.compare_digest(hashlib.sha256(recorded).digest(),hashlib.sha256(data).digest()):fail(409,'This upload already contains different bytes. Replace the photo.')
            return envelope({'uploaded':True,'media_id':media_id},request)
        # Network I/O happens outside the DB transaction; only a completed object is published.
        await run_in_threadpool(OBJECTS.write,key,bytes(data),m['mime']);stored=True
        current_actor=await run_in_threadpool(actor,request)
        with authorized_transaction(current_actor) as c:
            current=one(c,'SELECT * FROM media_assets WHERE id=%s FOR UPDATE',(media_id,))
            if not current:fail(404,'Photo is no longer in your scope.')
            authorize_upload(c,current_actor,current)
            if current['state'] not in ['reserved','uploading']:fail(409,'Upload already finalized.')
            incoming_sha=hashlib.sha256(data).hexdigest()
            if current['object_key']!=m['object_key']:
                if current['state']=='uploading' and current['sha256']==incoming_sha:
                    return envelope({'uploaded':True,'media_id':media_id},request)
                fail(409,'Another upload was recorded with different bytes. Replace the photo.')
            # Preserve bytes if the database commit result is ambiguous.
            linked=True
            c.execute("UPDATE media_assets SET state='uploading',object_key=%s,sha256=%s WHERE id=%s",(key,incoming_sha,media_id))
        # Keep immutable parts until bounded terminal-state cleanup. Concurrent
        # final-chunk retries may still be assembling the same saved photo.
    except (OSError,ValueError):
        fail(503,'Private storage is unavailable. Your report is retained; retry the photo.')
    finally:
        if stored and not linked:
            try:await run_in_threadpool(OBJECTS.delete,key)
            except OSError:pass
    return envelope({'uploaded':True,'media_id':media_id},request)
@app.post('/api/v1/media/{media_id}/complete',status_code=202)
def complete(media_id:uuid.UUID,request:Request,u=Depends(actor)):
    def authorized(c):
        asset=resource(c,'media_assets',media_id)
        authorize_upload(c,u,asset)
        return asset
    with authorized_transaction(u) as c:
        snapshot=authorized(c)
        replay=command_replay(c,u,request,{})
        if replay is not None:return envelope(replay,request)
        key=snapshot['object_key'] if snapshot['state']=='uploading' else None
    # A slow Storage service never holds a database connection or row lock.
    try:present=OBJECTS.exists(key) if key else False
    except OSError:fail(503,'Private storage is unavailable. Your report is retained; retry validation.')
    with authorized_transaction(u) as c:
        authorized(c)
        def perform():
            asset=one(c,'SELECT * FROM media_assets WHERE id=%s FOR UPDATE',(media_id,))
            if asset['state']=='uploading':
                if not present or not key or asset['object_key']!=key:fail(409,'Upload bytes before requesting validation, then retry with current facts.')
                c.execute("UPDATE media_assets SET state='quarantined' WHERE id=%s",(media_id,))
                asset['state']='quarantined'
                c.execute('INSERT INTO jobs(id,tenant_id,media_id,kind,dedupe_key) VALUES(%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING',(ident(),u['tenant_id'],media_id,'media.validate','media:'+str(media_id)))
            elif asset['state'] not in ['quarantined','ready','rejected']:fail(409,'Upload bytes before requesting validation.')
            return {'media_id':media_id,'state':asset['state']}
        out=command(c,u,request,{},perform)
    return envelope(out,request)
@app.get('/api/v1/media/{media_id}/download')
def download(media_id:uuid.UUID,request:Request,variant:Literal['derivative','original']='derivative',u=Depends(actor)):
    with authorized_transaction(u) as c:
        m=resource(c,'media_assets',media_id);can_media(c,u,m,original=(variant=='original'))
        if m['state']!='ready':fail(409,'This photo is not ready. The report remains available.')
        c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],u['id'],'media_original_view' if variant=='original' else 'media_view',media_id,request.state.request_id))
        out={'url':signed_url(m,u,'original' if variant=='original' else 'download'),'expires_in':300,'variant':variant,'size_bytes':m['size_bytes'],'mime':m['mime'],'download_chunk_bytes':UPLOAD_CHUNK_BYTES}
    return envelope(out,request)
@app.get('/api/v1/media/{media_id}/bytes')
def media_bytes(media_id:uuid.UUID,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        m=resource(c,'media_assets',media_id)
        kind=request.query_params.get('kind','download')
        can_media(c,u,m,original=(kind=='original'))
        if kind not in ['download','original']:fail(403,'A fresh download instruction is required.')
        verify_url(request,m,u,kind)
        if m['state']!='ready':fail(409,'Photo not ready.')
        original=kind=='original';key=m['object_key'] if original else m['derivative_key']
    try:data=OBJECTS.read(key)
    except (OSError,ValueError):fail(503,'Private storage is unavailable. Reconnect and retry.')
    headers={'Cache-Control':'private, no-store'}
    offset=request.query_params.get('chunk_offset')
    if original and offset is not None:
        try:offset=int(offset)
        except ValueError:fail(416,'Invalid photo byte range.')
        if offset not in (0,UPLOAD_CHUNK_BYTES) or offset>=len(data):fail(416,'Invalid photo byte range.')
        total=len(data);data=data[offset:offset+UPLOAD_CHUNK_BYTES]
        headers['Content-Range']=f'bytes {offset}-{offset+len(data)-1}/{total}'
        return Response(data,status_code=206,media_type=m['mime'],headers=headers)
    if original:headers['Content-Disposition']='attachment; filename="shield-original-'+str(media_id)+('.png' if m['mime']=='image/png' else '.jpg')+'"'
    return Response(data,media_type=m['mime'] if original else 'image/jpeg',headers=headers)

# The SPA shell is public, but operational data is always obtained through the scoped API.
DIST=ROOT/'frontend/dist'
if DIST.exists():
    app.mount('/assets',StaticFiles(directory=DIST/'assets'),name='assets')
    # Self-hosted faces (including the draft-Odia script font) are precached by the service worker.
    if (DIST/'fonts').is_dir():app.mount('/fonts',StaticFiles(directory=DIST/'fonts'),name='fonts')
    @app.get('/{path:path}',include_in_schema=False)
    def frontend(path:str):
        if path.startswith('api/'):fail(404,'Endpoint not available.')
        if path in ['sw.js','manifest.webmanifest','icon.svg']:
            asset=DIST/path
            if not asset.is_file():fail(404,'Asset not available.')
            return FileResponse(asset,headers={'Cache-Control':'no-cache'})
        return FileResponse(DIST/'index.html',headers={'Cache-Control':'no-cache'})
