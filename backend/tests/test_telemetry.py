import json
import sys
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.db import transaction, one
from backend.app import telemetry, extensions
from test_m0 import SITE, TENANT, admin, login, post, isolated_test_rate_limit


@pytest.fixture
def feed(monkeypatch):
    monkeypatch.delenv('SHIELD_TELEGRAM_BOT_TOKEN',raising=False)
    monkeypatch.delenv('SHIELD_TELEGRAM_CHAT_ID',raising=False)
    with admin() as c:
        c.execute('DELETE FROM telemetry_roads WHERE site_id=%s',(SITE,))
    yield login('reporter')
    with admin() as c:
        c.execute('DELETE FROM telemetry_incidents WHERE site_id=%s',(SITE,))


def reading(pm10=80, **updates):
    now = datetime.now(timezone.utc).isoformat()
    return dict(site_id=str(SITE),road_id='joda-1',latitude=22.0225,longitude=85.4251,
                pm10=pm10,pm2_5=40,source_time=now,sampled_at=now,
                source='open-meteo-cams-virtual',simulated_spike=pm10>=250,**updates)


def test_ingest_spike_replay_recovery_priority_and_map(feed,monkeypatch):
    route='/ingest/telemetry/virtual'
    assert post(feed,route,reading())['case_id'] is None
    body=reading(330);key=str(uuid.uuid4())
    spike=post(feed,route,body,key)
    assert spike['alert_status']=='not_configured' and spike['high']
    assert post(feed,route,body,key)==spike
    assert post(feed,route,reading(335))['case_id'] is None
    monkeypatch.setattr(extensions,'feature_flags',lambda *args:{'observation_map':True,'priority_rules':True,'related_observations':False})
    reviewer=login('reviewer')
    priority=reviewer.get('/api/v1/cases/'+spike['case_id']+'/priority')
    assert priority.status_code==200,priority.text
    assert priority.json()['data']['band']=='inspect_first'
    day=datetime.now(timezone.utc).date().isoformat()
    response=reviewer.get(f'/api/v1/sites/{SITE}/map?received_from={day}&received_to={day}&tz=UTC')
    assert response.status_code==200,response.text
    item=response.json()['data']['telemetry'][0]
    assert item['payload']['pm10']==335 and item['case_id']==spike['case_id']
    assert post(feed,route,reading(80))['case_id'] is None
    assert post(feed,route,reading(330))['case_id']!=spike['case_id']
    with transaction(uuid.uuid4()) as c:
        assert one(c,'SELECT count(*) AS n FROM telemetry_roads')['n']==0


def test_permissions_and_validation(feed):
    path='/api/v1/ingest/telemetry/virtual';headers={'Idempotency-Key':str(uuid.uuid4())}
    assert TestClient(app).post(path,json=reading(),headers=headers).status_code==401
    assert login('contractor').post(path,json=reading(),headers=headers).status_code==403
    wrong=reading();wrong['site_id']=str(uuid.uuid4())
    assert feed.post(path,json=wrong,headers=headers).status_code==403
    for field,value in [('pm10',-1),('pm2_5',None),('source','physical-sensor'),
                        ('source_time',(datetime.now(timezone.utc)-timedelta(hours=7)).isoformat()),
                        ('source_time','2026-12-12T12:00:00')]:
        invalid=reading();invalid[field]=value
        assert feed.post(path,json=invalid,headers=headers).status_code==422
    assert feed.post(path,json=reading()).status_code==422
    assert feed.post(path,json=reading(),headers={**headers,'X-CSRF-Token':'wrong'}).status_code==403


def test_out_of_order_and_payload_reuse(feed):
    body=reading();key=str(uuid.uuid4());post(feed,'/ingest/telemetry/virtual',body,key)
    changed={**body,'pm10':99}
    assert feed.post('/api/v1/ingest/telemetry/virtual',json=changed,headers={'Idempotency-Key':key}).status_code==409
    assert feed.post('/api/v1/ingest/telemetry/virtual',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409


@pytest.mark.parametrize('ok,expected',[(True,'sent'),(False,'failed')])
def test_telegram_delivery_and_no_duplicate_send(feed,monkeypatch,ok,expected):
    monkeypatch.setenv('SHIELD_TELEGRAM_BOT_TOKEN','test-token')
    monkeypatch.setenv('SHIELD_TELEGRAM_CHAT_ID','123')
    provider=Mock(return_value=Mock(json=lambda:{'ok':ok}))
    monkeypatch.setattr(telemetry.httpx,'post',provider)
    body=reading(330);key=str(uuid.uuid4())
    assert post(feed,'/ingest/telemetry/virtual',body,key)['alert_status']==expected
    assert post(feed,'/ingest/telemetry/virtual',body,key)['alert_status']==expected
    assert provider.call_count==1
    assert 'DEMO' in provider.call_args.kwargs['json']['text']


def test_feed_offsets_and_temporary_spike():
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
    from joda_feed_support import Feed
    client=Feed.__new__(Feed);client.site=str(SITE)
    now=datetime.now(timezone.utc).replace(tzinfo=None).isoformat()
    response=Mock();response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False)
    # json.load reads the response stream.
    response.read=Mock(return_value=json.dumps({'current':{'time':now,'pm10':80,'pm2_5':40}}))
    client.public=Mock();client.public.open.return_value=response
    sent=[]
    def request(path,payload,key):
        sent.append(payload);return {'data':{'case_id':None}}
    client.request=request
    client.cycle(spike=True);client.cycle()
    assert [p['pm10'] for p in sent]==[330,84,78,88,80,84,78,88]
    assert [p['pm2_5'] for p in sent[:4]]==[40,44,38,48]
    assert sum(p['simulated_spike'] for p in sent)==1
