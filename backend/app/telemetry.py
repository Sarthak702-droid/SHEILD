"""Explicitly virtual Open-Meteo feed; never represents installed roadside sensors."""
import os
import uuid
from datetime import datetime, timezone, timedelta
from typing import Literal

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, Request
from psycopg.types.json import Jsonb
from pydantic import Field, model_validator

from .db import one, rows
from .models import Strict
from .security import actor, authorized_transaction, command, digest, event, fail, ident, require_capability, resource, safe
from .configuration import validate_choice
from .geofencing import evaluate_report_geofence

router = APIRouter(prefix='/api/v1')


class Telemetry(Strict):
    site_id: uuid.UUID
    road_id: Literal['joda-1', 'joda-2', 'barbil-1', 'barbil-2']
    latitude: float = Field(ge=21.8, le=22.3, allow_inf_nan=False)
    longitude: float = Field(ge=85.2, le=85.6, allow_inf_nan=False)
    pm10: float = Field(ge=0, le=10000, allow_inf_nan=False)
    pm2_5: float = Field(ge=0, le=10000, allow_inf_nan=False)
    source_time: datetime
    sampled_at: datetime
    source: Literal['open-meteo-cams-virtual']
    simulated_spike: bool = False

    @model_validator(mode='after')
    def times(self):
        now = datetime.now(timezone.utc)
        for value in (self.source_time, self.sampled_at):
            if value.tzinfo is None or not now-timedelta(hours=6) <= value <= now+timedelta(minutes=5):
                raise ValueError('Use timezone-aware, fresh source and sample times (within six hours).')
        return self


def create_incident(c, u, body):
    rid, cid = ident(), ident()
    revision = validate_choice(c, body.site_id, 'categories', 'dust_event', None)
    geo = evaluate_report_geofence(c, body.site_id, body.longitude, body.latitude)
    note = (f'VIRTUAL sensor feed: Open-Meteo CAMS + road offset. PM10 {body.pm10}, '
            f'PM2.5 {body.pm2_5} µg/m³. Source {body.source_time.isoformat()}. '
            f'Simulated truck spike: {body.simulated_spike}. Demo inspection trigger; not a regulatory AQI determination.')
    c.execute('''INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,
        category,description,landmark_text,location,location_source,observed_at,schema_version,
        privacy_notice_version,config_revision,geofence_status,boundary_distance_m,nearest_sensitive_id,nearest_sensitive_m)
        VALUES(%s,%s,%s,%s,%s,%s,'dust_event',%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,
        'manual_pin',%s,1,'demo-1',%s,%s,%s,%s,%s)''',
        (rid,u['tenant_id'],body.site_id,u['id'],rid,digest(body.model_dump(mode='json')),note,
         'Virtual road '+body.road_id,body.longitude,body.latitude,body.sampled_at,revision,
         geo['geofence_status'],geo['boundary_distance_m'],geo['nearest_sensitive_id'],geo['nearest_sensitive_m']))
    c.execute('INSERT INTO cases(id,tenant_id,site_id,primary_report_id) VALUES(%s,%s,%s,%s)',(cid,u['tenant_id'],body.site_id,rid))
    event(c,u,resource(c,'cases',cid),'virtual_dust_spike_detected',{'priority':'inspect_first',**body.model_dump(mode='json')})
    c.execute('INSERT INTO telemetry_incidents(tenant_id,site_id,case_id,road_id) VALUES(%s,%s,%s,%s)',(u['tenant_id'],body.site_id,cid,body.road_id))
    return cid


def send_alert(u, site_id, cid, road):
    """Claim once after commit. Ambiguous network failures are recorded, never blindly resent."""
    with authorized_transaction(u) as c:
        require_capability(u,site_id,'report.create')
        item = one(c,"UPDATE telemetry_incidents SET alert_status='sending' WHERE case_id=%s AND site_id=%s AND alert_status='pending' RETURNING case_id",(cid,site_id))
    if not item:
        return
    from .worker import telegram_destination
    token, chat = os.environ.get('SHIELD_TELEGRAM_BOT_TOKEN'), telegram_destination(site_id,'reviewer')
    status = 'not_configured'
    if token and chat:
        try:
            response = httpx.post(f'https://api.telegram.org/bot{token}/sendMessage', json={
                'chat_id':chat, 'text':f'SHIELD DEMO — high inspection priority\nVirtual road {road}\nSimulated/model-backed dust trigger.\nCase {cid}'},timeout=10)
            response.raise_for_status()
            status = 'sent' if response.json().get('ok') is True else 'failed'
        except (httpx.HTTPError, ValueError):
            status = 'failed'  # Never log a provider URL: it contains the bot token.
    with authorized_transaction(u) as c:
        c.execute('UPDATE telemetry_incidents SET alert_status=%s WHERE case_id=%s',(status,cid))


@router.post('/ingest/telemetry/virtual')
def ingest(body: Telemetry, request: Request, u=Depends(actor)):
    require_capability(u,body.site_id,'report.create')
    with authorized_transaction(u) as c:
        def perform():
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(f'telemetry:{u["tenant_id"]}:{body.site_id}:{body.road_id}',))
            previous = one(c,'SELECT * FROM telemetry_roads WHERE site_id=%s AND road_id=%s',(body.site_id,body.road_id))
            if previous and body.sampled_at <= previous['sampled_at']:
                fail(409,'A newer road reading exists; do not replay it with a new operation ID.')
            high = body.pm10 >= 250  # Demonstration trigger in µg/m³, not a health/regulatory limit.
            cid = create_incident(c,u,body) if high and not (previous and previous['high']) else None
            c.execute('''INSERT INTO telemetry_roads(tenant_id,site_id,road_id,payload,sampled_at,high)
                VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(tenant_id,site_id,road_id) DO UPDATE SET
                payload=excluded.payload,sampled_at=excluded.sampled_at,high=excluded.high,received_at=now()''',
                (u['tenant_id'],body.site_id,body.road_id,Jsonb(body.model_dump(mode='json')),body.sampled_at,high))
            return {'road_id':body.road_id,'case_id':cid,'high':high}
        result = command(c,u,request,body.model_dump(mode='json'),perform)
    if result['case_id']:
        send_alert(u,body.site_id,result['case_id'],body.road_id)
        with authorized_transaction(u) as c:
            result = {**result,'alert_status':one(c,'SELECT alert_status FROM telemetry_incidents WHERE case_id=%s',(result['case_id'],))['alert_status']}
    return {'data':safe(result)}


def latest_roads(c, site_id):
    return safe(rows(c,'''SELECT r.payload,r.high,r.received_at,i.case_id,i.alert_status FROM telemetry_roads r
        LEFT JOIN LATERAL(SELECT case_id,alert_status FROM telemetry_incidents WHERE site_id=r.site_id
        AND road_id=r.road_id ORDER BY created_at DESC LIMIT 1) i ON true WHERE r.site_id=%s ORDER BY r.road_id''',(site_id,)))

# Device-key API: keys are independently enrolled and bound to one site/device/issuer.
import hashlib
import secrets
import threading
import time
from .db import transaction
from .models import Version
from .security import roles, require_task, lock_case, advance

class SensorReading(Strict):
    id: uuid.UUID
    site_id: uuid.UUID
    device_id: uuid.UUID
    latitude: float = Field(ge=-90,le=90,allow_inf_nan=False)
    longitude: float = Field(ge=-180,le=180,allow_inf_nan=False)
    pm25: float = Field(ge=0,le=10000,allow_inf_nan=False)
    pm10: float = Field(ge=0,le=10000,allow_inf_nan=False)
    recorded_at: datetime
    source_time: datetime | None = None
    simulated_event: Literal['spike','clog'] | None = None

    @model_validator(mode='after')
    def fresh(self):
        now=datetime.now(timezone.utc)
        if self.recorded_at.tzinfo is None or not now-timedelta(minutes=5)<=self.recorded_at<=now+timedelta(seconds=30):
            raise ValueError('A fresh timezone-aware recorded_at is required.')
        if self.source_time is not None and (self.source_time.tzinfo is None or not now-timedelta(hours=6)<=self.source_time<=now+timedelta(minutes=5)):
            raise ValueError('Model source time must be fresh and timezone aware.')
        return self

class SensorEnrollment(Strict):
    name: str = Field(min_length=1,max_length=100)
    reporter_id: uuid.UUID
    source: Literal['virtual_open_meteo','physical_sensor'] = 'virtual_open_meteo'

@router.post('/sites/{site_id}/sensors',status_code=201)
def enroll_sensor(site_id: uuid.UUID, body: SensorEnrollment, request: Request, u=Depends(actor)):
    require_capability(u,site_id,'access.manage')
    with authorized_transaction(u) as c:
        if not one(c,"SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.site_id=%s AND m.user_id=%s AND m.active AND u.active AND m.role IN ('reporter','reviewer','inspector')",(site_id,body.reporter_id)):
            fail(422,'Bind the sensor to an active reporting account at this site.')
        key=secrets.token_urlsafe(32);device_id=ident()
        c.execute('INSERT INTO sensor_devices(id,tenant_id,site_id,name,key_hash,reporter_id,source) VALUES(%s,%s,%s,%s,%s,%s,%s)',(device_id,u['tenant_id'],site_id,body.name,hashlib.sha256(key.encode()).hexdigest(),body.reporter_id,body.source))
        c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,\'sensor_enrolled\',%s,%s)',(ident(),u['tenant_id'],u['id'],device_id,request.state.request_id))
    return {'data':{'device_id':device_id,'site_id':str(site_id),'device_key':key,'notice':'Save this key privately; it is shown once.'}}

@router.post('/sites/{site_id}/sensors/{device_id}/revoke')
def revoke_sensor(site_id:uuid.UUID,device_id:uuid.UUID,request:Request,u=Depends(actor)):
    require_capability(u,site_id,'access.manage')
    with authorized_transaction(u) as c:
        changed=one(c,'UPDATE sensor_devices SET active=false WHERE id=%s AND site_id=%s RETURNING id',(device_id,site_id))
        if not changed:fail(404,'Sensor not available.')
        c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,\'sensor_revoked\',%s,%s)',(ident(),u['tenant_id'],u['id'],device_id,request.state.request_id))
    return {'data':{'revoked':True}}

def sensor_identity(request):
    key=request.headers.get('x-device-key','')
    if not 32<=len(key)<=200:fail(401,'Valid X-Device-Key required.')
    with transaction() as c:
        device=one(c,'SELECT * FROM sensor_device_identity(%s)',(hashlib.sha256(key.encode()).hexdigest(),))
    if not device:fail(401,'Device key is invalid or revoked.')
    with transaction(device['tenant_id']) as c:
        user=one(c,'SELECT * FROM users WHERE id=%s AND active',(device['reporter_id'],))
        if not user:fail(403,'Sensor reporting account is inactive.')
        user['memberships']=rows(c,'SELECT m.site_id,m.role FROM memberships m JOIN sites s ON s.id=m.site_id WHERE m.user_id=%s AND m.active AND s.active',(user['id'],))
    user.update(request=request,config_owner_sites=[],export_sites=[])
    require_capability(user,device['site_id'],'report.create')
    return device,user

def sensor_case(c,u,device,body,status):
    # Construct the normal report using the actual device coordinates and source disclosure.
    rid,cid=ident(),ident();revision=validate_choice(c,body.site_id,'categories','dust_event',None)
    geo=evaluate_report_geofence(c,body.site_id,body.longitude,body.latitude)
    virtual=device['source']=='virtual_open_meteo'
    description=(f'{"VIRTUAL model-backed feed" if virtual else "Physical device feed"}: {device["name"]}. '
        f'{status}; PM10 {body.pm10}, PM2.5 {body.pm25} µg/m³. '
        f'Simulated event: {body.simulated_event or "none"}. '
        + ('Sensor appears stuck; cleaning/inspection required. Not valid pollution evidence.' if status=='fouled_sensor' else 'Demo dust trigger; human inspection required, not a regulatory AQI determination.'))
    c.execute('''INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,
        description,landmark_text,location,location_source,observed_at,schema_version,privacy_notice_version,
        config_revision,geofence_status,boundary_distance_m,nearest_sensitive_id,nearest_sensitive_m)
        VALUES(%s,%s,%s,%s,%s,%s,'dust_event',%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,
        'manual_pin',%s,1,'demo-1',%s,%s,%s,%s,%s)''',
        (rid,u['tenant_id'],body.site_id,u['id'],rid,digest(body.model_dump(mode='json')),description,
         device['name'],body.longitude,body.latitude,body.recorded_at,revision,
         geo['geofence_status'],geo['boundary_distance_m'],geo['nearest_sensitive_id'],geo['nearest_sensitive_m']))
    c.execute('INSERT INTO cases(id,tenant_id,site_id,primary_report_id) VALUES(%s,%s,%s,%s)',(cid,u['tenant_id'],body.site_id,rid))
    event(c,u,resource(c,'cases',cid),status,{'device_id':str(body.device_id),'reading_id':str(body.id),'source':device['source'],'simulated_event':body.simulated_event})
    return cid,None


def maintenance_ticket(c,u,device,body):
    partner=one(c,"""SELECT p.user_id FROM hardware_partners p JOIN memberships m ON m.user_id=p.user_id AND m.site_id=p.site_id
        JOIN users u ON u.id=p.user_id WHERE p.site_id=%s AND p.amc_active AND m.active AND m.role='hardware_partner' AND u.active ORDER BY p.user_id LIMIT 1""",(body.site_id,))
    tid=ident()
    c.execute("""INSERT INTO tasks(id,tenant_id,site_id,sensor_device_id,assignee_id,kind,due_at,instructions)
        VALUES(%s,%s,%s,%s,%s,'maintenance',now()+interval '2 hours',%s)""",
        (tid,u['tenant_id'],body.site_id,body.device_id,partner['user_id'] if partner else None,
         'Inspect and clean sensor '+device['name']+'. Verify fresh varied readings after servicing. Sensor fault only; no pollution case.'))
    c.execute("INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,'sensor_maintenance_created',%s,%s)",
        (ident(),u['tenant_id'],u['id'],tid,u['request'].state.request_id))
    return None,tid

@router.post('/ingest/telemetry')
def ingest_device(body: SensorReading, request:Request, background_tasks:BackgroundTasks):
    identity,u=sensor_identity(request)
    if body.site_id!=identity['site_id'] or body.device_id!=identity['id']:fail(403,'Device key is bound to another site or device.')
    payload=body.model_dump(mode='json');hash_=digest(payload)
    with authorized_transaction(u) as c:
        device=one(c,'SELECT * FROM sensor_devices WHERE id=%s AND active FOR SHARE',(body.device_id,))
        if not device or not secrets.compare_digest(device['key_hash'],hashlib.sha256(request.headers.get('x-device-key','').encode()).hexdigest()):fail(401,'Device revoked or key rotated.')
        if device['source']=='physical_sensor' and body.simulated_event:fail(422,'Simulated events require a virtual device.')
        if device['source']=='virtual_open_meteo' and body.source_time is None:fail(422,'Virtual model readings require source_time.')
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('sensor:'+str(body.device_id),))
        old=one(c,'SELECT * FROM sensor_readings WHERE id=%s',(body.id,))
        if old:
            if old['payload_hash']!=hash_:fail(409,'Reading ID already used for different input.')
            incident=one(c,'SELECT id,case_id,task_id,alert_status FROM sensor_events WHERE reading_id=%s',(body.id,))
            return {'data':safe({'id':old['id'],'status':old['status'],'event':incident})}
        recent=rows(c,'SELECT pm10,status,recorded_at FROM sensor_readings WHERE device_id=%s ORDER BY recorded_at DESC LIMIT 4',(body.device_id,))
        if recent and body.recorded_at<=recent[0]['recorded_at']:fail(409,'Reading must be newer than the device’s latest sample.')
        if recent and body.recorded_at<recent[0]['recorded_at']+timedelta(seconds=10):fail(429,'Device cadence must be at least ten seconds.')
        fouled=len(recent)==4 and all(r['pm10']==body.pm10 for r in recent)
        status='fouled_sensor' if fouled else 'dust_spike' if body.pm10>=300 else 'ok'
        c.execute('''INSERT INTO sensor_readings(id,tenant_id,site_id,device_id,location,pm25,pm10,status,recorded_at,source_time,simulated_event,payload_hash)
            VALUES(%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,%s,%s,%s,%s,%s,%s,%s)''',
            (body.id,u['tenant_id'],body.site_id,body.device_id,body.longitude,body.latitude,body.pm25,body.pm10,status,body.recorded_at,body.source_time,body.simulated_event,hash_))
        incident=None
        if status!='ok' and (not recent or recent[0]['status']!=status):
            cid,tid=(maintenance_ticket(c,u,device,body) if status=='fouled_sensor' else sensor_case(c,u,device,body,status));eid=ident()
            c.execute('INSERT INTO sensor_events(id,tenant_id,site_id,device_id,reading_id,case_id,task_id,kind) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)',(eid,u['tenant_id'],body.site_id,body.device_id,body.id,cid,tid,status))
            incident={'id':eid,'case_id':cid,'task_id':tid,'alert_status':'pending'}
    if incident:
        from .worker import process_sensor_alert
        background_tasks.add_task(process_sensor_alert,u['tenant_id'])
    return {'data':safe({'id':body.id,'status':status,'event':incident})}

_baseline_lock=threading.Lock()
_baseline_cache={}
def corridor_baseline():
    # No SHIELD credentials are sent upstream. Cache to avoid polling CAMS at UI cadence.
    with _baseline_lock:
        if _baseline_cache and time.monotonic()-_baseline_cache['fetched']<300:return _baseline_cache['data']
        try:
            response=httpx.get('https://air-quality-api.open-meteo.com/v1/air-quality',params={
                'latitude':'22.0225,22.116','longitude':'85.4251,85.383','current':'pm10,pm2_5'},timeout=8)
            response.raise_for_status();values=response.json()
            if not isinstance(values,list) or len(values)!=2:raise ValueError('Unexpected model response')
            data={'available':True,'source':'Open-Meteo / CAMS regional model estimates','locations':[
                {'name':name,'current':value['current'],'units':value['current_units']} for name,value in zip(('Joda','Barbil'),values)]}
            _baseline_cache.update(fetched=time.monotonic(),data=data)
            return data
        except (httpx.HTTPError,ValueError,KeyError,TypeError):
            return {'available':False,'source':'Open-Meteo / CAMS','locations':[],'notice':'Model baseline unavailable; sensor readings remain independent.'}

@router.get('/sites/{site_id}/telemetry/live')
def live_telemetry(site_id:uuid.UUID,u=Depends(actor)):
    require_capability(u,site_id,'case.review')
    with authorized_transaction(u) as c:
        readings=rows(c,'''SELECT d.id AS device_id,d.name,d.source,s.id,s.pm25,s.pm10,s.status,s.recorded_at,s.source_time,s.simulated_event,
            ST_X(s.location::geometry) longitude,ST_Y(s.location::geometry) latitude,
            (s.recorded_at IS NULL OR s.recorded_at<now()-interval '90 seconds') stale,
            e.case_id,e.task_id,e.alert_status
            FROM sensor_devices d LEFT JOIN LATERAL(SELECT * FROM sensor_readings WHERE device_id=d.id ORDER BY recorded_at DESC LIMIT 1) s ON true
            LEFT JOIN LATERAL(SELECT case_id,task_id,alert_status FROM sensor_events WHERE device_id=d.id ORDER BY created_at DESC LIMIT 1) e ON true
            WHERE d.site_id=%s AND d.active ORDER BY d.name LIMIT 100''',(site_id,))
    return {'data':safe({'sensors':readings,'baseline':corridor_baseline(),'as_of':datetime.now(timezone.utc),'notice':'Virtual devices are simulated; flat regional model output alone is not proof of hardware fouling.'})}

class MaintenanceResult(Version):
    note:str=Field(min_length=5,max_length=2000)

@router.post('/tasks/{task_id}/maintenance')
def complete_maintenance(task_id:uuid.UUID,body:MaintenanceResult,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        task=resource(c,'tasks',task_id);require_task(u,task)
        require_capability(u,task['site_id'],'sensor.maintain')
        if not one(c,'SELECT 1 FROM hardware_partners WHERE site_id=%s AND user_id=%s AND amc_active',(task['site_id'],u['id'])):fail(403,'An active site AMC is required for sensor maintenance.')
        def perform():
            current=one(c,'SELECT * FROM tasks WHERE id=%s FOR UPDATE',(task_id,))
            if current['kind']!='maintenance' or current['version']!=body.expected_version or current['status'] not in ('assigned','in_progress','rework'):fail(409,'Maintenance task changed; refresh before sending.')
            c.execute("UPDATE tasks SET status='accepted',version=version+1 WHERE id=%s",(task_id,))
            c.execute('INSERT INTO sensor_maintenance_results(id,tenant_id,site_id,task_id,actor_id,payload) VALUES(%s,%s,%s,%s,%s,%s)',
                (ident(),u['tenant_id'],current['site_id'],task_id,u['id'],Jsonb(body.model_dump(mode='json'))))
            c.execute("INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,'sensor_maintenance_recorded',%s,%s)",
                (ident(),u['tenant_id'],u['id'],task_id,request.state.request_id))
            return {'task_id':str(task_id),'status':'accepted','version':current['version']+1}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':result}

class HardwarePartnerChange(Strict):
    user_id:uuid.UUID
    expected_version:int=Field(ge=0)
    amc_active:bool
    amc_reference:str=Field(max_length=200)
    reason:str=Field(min_length=5,max_length=2000)

@router.get('/sites/{site_id}/hardware-partners')
def hardware_partners(site_id:uuid.UUID,u=Depends(actor)):
    require_capability(u,site_id,'access.manage')
    with authorized_transaction(u) as c:
        candidates=rows(c,"""SELECT u.id,u.display_name,u.identifier,COALESCE(p.version,0) version,
            COALESCE(p.amc_active,false) amc_active,COALESCE(p.amc_reference,'') amc_reference
            FROM memberships m JOIN users u ON u.id=m.user_id LEFT JOIN hardware_partners p ON p.user_id=u.id AND p.site_id=m.site_id
            WHERE m.site_id=%s AND m.role='hardware_partner' AND m.active AND u.active ORDER BY u.display_name LIMIT 100""",(site_id,))
        tasks=rows(c,"""SELECT t.id,t.version,t.status,t.assignee_id,d.name FROM tasks t JOIN sensor_devices d ON d.id=t.sensor_device_id
            WHERE t.site_id=%s AND t.kind='maintenance' AND t.status IN ('assigned','in_progress','rework') ORDER BY t.due_at LIMIT 100""",(site_id,))
    return {'data':safe({'partners':[p for p in candidates if p['amc_active']],'candidates':candidates,'tasks':tasks})}

@router.post('/sites/{site_id}/hardware-partners')
def update_hardware_partner(site_id:uuid.UUID,body:HardwarePartnerChange,request:Request,u=Depends(actor)):
    require_capability(u,site_id,'access.manage')
    if not body.reason.strip() or (body.amc_active and not body.amc_reference.strip()):fail(422,'An active AMC requires a reference and a nonblank reason.')
    with authorized_transaction(u) as c:
        def perform():
            if not one(c,"SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.site_id=%s AND m.user_id=%s AND m.role='hardware_partner' AND m.active AND u.active",(site_id,body.user_id)):
                fail(422,'Assign an active hardware-partner site membership first.')
            old=one(c,'SELECT version FROM hardware_partners WHERE site_id=%s AND user_id=%s FOR UPDATE',(site_id,body.user_id))
            if (old['version'] if old else 0)!=body.expected_version:fail(409,'Partner record changed. Refresh before saving.')
            version=body.expected_version+1
            c.execute('''INSERT INTO hardware_partners(tenant_id,site_id,user_id,amc_active,amc_reference,updated_by,version)
                VALUES(%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(tenant_id,site_id,user_id) DO UPDATE SET
                amc_active=excluded.amc_active,amc_reference=excluded.amc_reference,updated_by=excluded.updated_by,version=excluded.version,updated_at=now()''',
                (u['tenant_id'],site_id,body.user_id,body.amc_active,body.amc_reference.strip(),u['id'],version))
            c.execute("INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,'hardware_partner_amc_changed',%s,%s)",(ident(),u['tenant_id'],u['id'],body.user_id,request.state.request_id))
            return {'version':version}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':result}

class MaintenanceAssignment(Version):
    assignee_id:uuid.UUID
    reason:str=Field(min_length=5,max_length=2000)

@router.post('/sites/{site_id}/maintenance-tasks/{task_id}/assign')
def assign_maintenance(site_id:uuid.UUID,task_id:uuid.UUID,body:MaintenanceAssignment,request:Request,u=Depends(actor)):
    require_capability(u,site_id,'access.manage')
    with authorized_transaction(u) as c:
        def perform():
            t=one(c,'SELECT * FROM tasks WHERE id=%s AND site_id=%s FOR UPDATE',(task_id,site_id))
            if not t or t['kind']!='maintenance':fail(404,'Maintenance ticket not available.')
            if t['version']!=body.expected_version or t['status'] not in ('assigned','rework','in_progress'):fail(409,'Ticket changed. Refresh before assignment.')
            if not one(c,"""SELECT 1 FROM hardware_partners p JOIN memberships m ON m.user_id=p.user_id AND m.site_id=p.site_id
                JOIN users u ON u.id=p.user_id WHERE p.site_id=%s AND p.user_id=%s AND p.amc_active AND m.role='hardware_partner' AND m.active AND u.active""",(site_id,body.assignee_id)):
                fail(422,'Select an active AMC hardware partner at this site.')
            c.execute('UPDATE tasks SET assignee_id=%s,version=version+1 WHERE id=%s',(body.assignee_id,task_id))
            c.execute("INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,'sensor_maintenance_assigned',%s,%s)",(ident(),u['tenant_id'],u['id'],task_id,request.state.request_id))
            return {'task_id':str(task_id),'version':t['version']+1}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':result}
