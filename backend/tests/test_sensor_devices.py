import hashlib
import uuid
from datetime import datetime,timezone,timedelta
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app import telemetry,extensions,worker
from backend.app.db import transaction,one
from test_m0 import SITE,TENANT,USER,admin,login,post,isolated_test_rate_limit

@pytest.fixture
def sensor(monkeypatch):
    device=uuid.uuid4();key='test-device-key-'+uuid.uuid4().hex
    with admin() as c:
        c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,'hardware_partner') ON CONFLICT DO NOTHING",(TENANT,USER['contractor']['id'],SITE))
        c.execute("INSERT INTO hardware_partners(tenant_id,site_id,user_id,amc_active,amc_reference,updated_by) VALUES(%s,%s,%s,true,'TEST AMC',%s) ON CONFLICT(tenant_id,site_id,user_id) DO UPDATE SET amc_active=true",(TENANT,SITE,USER['contractor']['id'],USER['admin']['id']))
        c.execute("INSERT INTO sensor_devices(id,tenant_id,site_id,name,key_hash,reporter_id,source) VALUES(%s,%s,%s,'Test virtual sensor',%s,%s,'virtual_open_meteo')",(device,TENANT,SITE,hashlib.sha256(key.encode()).hexdigest(),USER['reporter']['id']))
    monkeypatch.setattr(telemetry,'corridor_baseline',lambda:{'available':False,'locations':[]})
    yield device,key
    with admin() as c:
        c.execute('DELETE FROM sensor_events WHERE device_id=%s',(device,))
        c.execute('DELETE FROM sensor_maintenance_results WHERE task_id IN (SELECT id FROM tasks WHERE sensor_device_id=%s)',(device,))
        c.execute('DELETE FROM tasks WHERE sensor_device_id=%s',(device,))
        c.execute('DELETE FROM hardware_partners WHERE user_id=%s',(USER['contractor']['id'],))
        c.execute('DELETE FROM sensor_readings WHERE device_id=%s',(device,))
        c.execute('DELETE FROM sensor_devices WHERE id=%s',(device,))
        c.execute("DELETE FROM memberships WHERE user_id=%s AND role='hardware_partner'",(USER['contractor']['id'],))


def payload(device,pm10=80,index=0,**changes):
    return dict(id=str(uuid.uuid4()),site_id=str(SITE),device_id=str(device),latitude=22.0225,longitude=85.4251,
        pm25=40,pm10=pm10,recorded_at=(datetime.now(timezone.utc)-timedelta(seconds=120-index*15)).isoformat(),
        source_time=datetime.now(timezone.utc).isoformat(),**changes)


def send(sensor,body):
    return TestClient(app).post('/api/v1/ingest/telemetry',json=body,headers={'X-Device-Key':sensor[1]})


def test_device_key_scope_revocation_and_replay(sensor):
    body=payload(sensor[0]);client=TestClient(app)
    assert client.post('/api/v1/ingest/telemetry',json=body).status_code==401
    wrong={**body,'site_id':str(uuid.uuid4())}
    assert send(sensor,wrong).status_code==403
    first=send(sensor,body);assert first.status_code==200,first.text
    assert send(sensor,body).json()==first.json()
    assert send(sensor,{**body,'pm10':90}).status_code==409
    with admin() as c:c.execute('UPDATE sensor_devices SET active=false WHERE id=%s',(sensor[0],))
    assert send(sensor,payload(sensor[0],index=1)).status_code==401


def test_spike_to_fouling_maintenance_and_recovery(sensor,monkeypatch):
    records=[]
    for i in range(5):
        response=send(sensor,payload(sensor[0],330,i));assert response.status_code==200,response.text
        records.append(response.json()['data'])
    assert [r['status'] for r in records]==['dust_spike']*4+['fouled_sensor']
    assert records[0]['event']['case_id'] and records[4]['event']['task_id']
    assert records[4]['event']['case_id'] is None
    assert all(r['event'] is None for r in records[1:4])
    assert send(sensor,payload(sensor[0],330,5)).json()['data']['event'] is None
    partner=login('contractor');tid=records[4]['event']['task_id']
    detail=partner.get('/api/v1/tasks/'+tid);assert detail.status_code==200,detail.text
    assert detail.json()['data']['allowed_actions']==['maintenance']
    assert detail.json()['data']['case_id'] is None
    assert partner.get('/api/v1/cases/'+records[0]['event']['case_id']).status_code in (403,404)
    assert login('reviewer').get('/api/v1/tasks/'+tid).status_code==404
    result=post(partner,'/tasks/'+tid+'/maintenance',{'expected_version':1,'note':'Cleaned inlet; awaiting varied readings.'})
    assert result['status']=='accepted'
    assert login('reporter').get('/api/v1/tasks/'+tid).status_code==404
    assert send(sensor,payload(sensor[0],85,6)).json()['data']['status']=='ok'
    live=login('reviewer').get(f'/api/v1/sites/{SITE}/telemetry/live')
    assert live.status_code==200,live.text
    assert next(s for s in live.json()['data']['sensors'] if s['device_id']==str(sensor[0]))['status']=='ok'
    assert login('reporter').get(f'/api/v1/sites/{SITE}/telemetry/live').status_code==403


def test_fouled_sensor_suppresses_corroboration(sensor,monkeypatch):
    monkeypatch.setattr(extensions,'feature_flags',lambda *a:{'priority_rules':True,'observation_map':True,'related_observations':False})
    first=send(sensor,payload(sensor[0],350,0)).json()['data']
    reviewer=login('reviewer');case=first['event']['case_id']
    priority=reviewer.get('/api/v1/cases/'+case+'/priority').json()['data']
    assert priority['components']['C']==1 and priority['band']=='inspect_first'
    assert 'virtual' in priority['limitations'].lower()
    for i in range(1,5):assert send(sensor,payload(sensor[0],350,i)).status_code==200
    priority=reviewer.get('/api/v1/cases/'+case+'/priority').json()['data']
    assert priority['components']['C'] is None and priority['band']=='inspect_first'
    assert 'persists after baseline recovery' in priority['limitations']
    assert send(sensor,payload(sensor[0],80,5)).status_code==200
    recovered=reviewer.get('/api/v1/cases/'+case+'/priority').json()['data']
    assert recovered['components']['C']==pytest.approx(80/350) and recovered['band']=='inspect_first'


def test_distance_scope_and_rls(sensor,monkeypatch):
    monkeypatch.setattr(extensions,'feature_flags',lambda *a:{'priority_rules':True,'related_observations':False})
    spike=send(sensor,payload(sensor[0],350)).json()['data'];case=spike['event']['case_id']
    with admin() as c:
        c.execute('UPDATE reports SET location=ST_SetSRID(ST_MakePoint(85.5,22.2),4326)::geography WHERE id=(SELECT primary_report_id FROM cases WHERE id=%s)',(case,))
    context=login('reviewer').get('/api/v1/cases/'+case+'/priority').json()['data']
    assert context['components']['C'] is None
    with transaction(uuid.uuid4()) as c:assert one(c,'SELECT count(*) n FROM sensor_readings')['n']==0


@pytest.mark.parametrize('ok,expected',[(True,'sent'),(False,'failed')])
def test_worker_alert_claims_once_and_provider_failure(sensor,monkeypatch,ok,expected):
    monkeypatch.setenv('SHIELD_TELEGRAM_BOT_TOKEN','test-token');monkeypatch.setenv('SHIELD_TELEGRAM_CHAT_ID','123')
    response=Mock();response.json.return_value={'ok':ok}
    provider=Mock(return_value=response);monkeypatch.setattr(worker.httpx,'post',provider)
    result=send(sensor,payload(sensor[0],330)).json()['data']
    assert not worker.process_sensor_alert(TENANT)
    assert provider.call_count==1
    assert 'VIRTUAL' in provider.call_args.kwargs['json']['text']
    with transaction(TENANT) as c:assert one(c,'SELECT alert_status FROM sensor_events WHERE id=%s',(result['event']['id'],))['alert_status']==expected


def test_invalid_times_values_and_cadence(sensor):
    for changes in ({'pm10':-1},{'source_time':None},{'recorded_at':'2026-12-13T00:00:00'}):
        body={**payload(sensor[0]),**changes}
        assert send(sensor,body).status_code==422
    first=payload(sensor[0]);assert send(sensor,first).status_code==200
    fast={**first,'id':str(uuid.uuid4()),'recorded_at':(datetime.fromisoformat(first['recorded_at'])+timedelta(seconds=1)).isoformat()}
    assert send(sensor,fast).status_code==429


def test_pure_hardware_partner_has_sensor_tasks_but_no_case_powers(sensor):
    with admin() as c:
        c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,'hardware_partner') ON CONFLICT DO NOTHING",(TENANT,USER['unconfigured']['id'],SITE))
        before=c.execute('SELECT count(*) n FROM cases WHERE site_id=%s',(SITE,)).fetchone()['n']
    try:
        coordinator=login('admin')
        post(coordinator,f'/sites/{SITE}/hardware-partners',dict(user_id=USER['unconfigured']['id'],expected_version=0,amc_active=True,amc_reference='SYNTHETIC RBAC AMC',reason='Synthetic role isolation check'))
        for i in range(5):result=send(sensor,payload(sensor[0],80,i)).json()['data']
        assert result['event']['case_id'] is None
        tid=result['event']['task_id']
        with admin() as c:assert c.execute('SELECT count(*) n FROM cases WHERE site_id=%s',(SITE,)).fetchone()['n']==before
        post(coordinator,f'/sites/{SITE}/maintenance-tasks/{tid}/assign',dict(assignee_id=USER['unconfigured']['id'],expected_version=1,reason='Assign maintenance to the isolated hardware role'))
        partner=login('unconfigured')
        session=partner.get('/api/v1/session').json()['data']
        assert set(session['memberships'][0]['capabilities'])=={'field.sync','task.assigned','sensor.maintain'}
        assert partner.get('/api/v1/cases?site_id='+str(SITE)).status_code==403
        assert partner.get(f'/api/v1/sites/{SITE}/telemetry/live').status_code==403
        task=partner.get('/api/v1/tasks/'+tid).json()['data']
        assert task['case_id'] is None and task['allowed_actions']==['maintenance']
        assert post(partner,'/tasks/'+tid+'/maintenance',dict(expected_version=2,note='Cleaned the inlet; awaiting fresh varied measurements.'))['status']=='accepted'
        assert login('reviewer').get('/api/v1/tasks/'+tid).status_code==404
    finally:
        with admin() as c:
            c.execute('DELETE FROM hardware_partners WHERE user_id=%s',(USER['unconfigured']['id'],))
            c.execute("DELETE FROM memberships WHERE user_id=%s AND role='hardware_partner'",(USER['unconfigured']['id'],))


def test_hosted_baseline_poller_keeps_live_cli_samples_authoritative(sensor,monkeypatch):
    import json
    from backend.app.demo_feed import poll_hosted_demo
    config=dict(tenant_id=str(TENANT),site_id=str(SITE),devices=[dict(device_id=str(sensor[0]),device_key=sensor[1],latitude=22.0225,longitude=85.4251)])
    monkeypatch.setenv('SHIELD_HOSTED_SENSOR_DEMO_JSON',json.dumps(config))
    now=datetime.now(timezone.utc).replace(tzinfo=None).isoformat()
    response=Mock();response.json.return_value=[{'current':{'time':now,'pm10':80,'pm2_5':40}}]*2
    monkeypatch.setattr(telemetry.httpx,'get',Mock(return_value=response))
    assert poll_hosted_demo()==1
    assert poll_hosted_demo()==0
