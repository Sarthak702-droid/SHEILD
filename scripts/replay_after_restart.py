"""Prepare before replacing the API process; verify the original response after a real restart."""
import json,sys,uuid
from datetime import datetime,timezone
from pathlib import Path
import httpx
R=Path(__file__).resolve().parents[1];target=R/'.runtime/restart-replay.json';creds=json.loads((R/'.runtime/demo-accounts.json').read_text())
with httpx.Client(base_url='http://127.0.0.1:4180',headers={'Origin':'http://127.0.0.1:4180'}) as c:
 s=c.post('/api/v1/session/login',json={'identifier':'reporter@shield.demo','password':creds['password']});s.raise_for_status();c.headers['X-CSRF-Token']=s.json()['data']['csrf_token']
 if sys.argv[1]=='prepare':
  value={'key':str(uuid.uuid4()),'body':{'client_report_id':str(uuid.uuid4()),'site_id':str(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor A')),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'SYNTHETIC actual API restart replay','schema_version':1,'privacy_notice_version':'demo-1'}}
  r=c.post('/api/v1/reports',json=value['body'],headers={'Idempotency-Key':value['key']});r.raise_for_status();value['response']=r.json()['data'];target.write_text(json.dumps(value));print('Report committed before API process replacement; replay identity saved privately.')
 else:
  value=json.loads(target.read_text())
  for _ in range(3):
   r=c.post('/api/v1/reports',json=value['body'],headers={'Idempotency-Key':value['key']});r.raise_for_status();assert r.json()['data']==value['response']
  changed=c.post('/api/v1/reports',json={**value['body'],'description':'Changed payload must be rejected'},headers={'Idempotency-Key':value['key']});assert changed.status_code==409
  same=c.post('/api/v1/reports',json=value['body'],headers={'Idempotency-Key':str(uuid.uuid4())});same.raise_for_status();assert same.json()['data']['report_id']==value['response']['report_id']
  review=c.post('/api/v1/session/login',json={'identifier':'reviewer@shield.demo','password':creds['password']});review.raise_for_status()
  case=c.get('/api/v1/cases/'+value['response']['case_id']);case.raise_for_status();events=case.json()['data']['events'];assert len(events)==1 and events[0]['event_type']=='report_received'
  (R/'.runtime/restart-result.json').write_text(json.dumps({'status':'passed','scope':'Original committed response replayed three times after actual Compose API restart; changed payload denied; one initial event retained','report_id':value['response']['report_id'],'case_id':value['response']['case_id'],'initial_events':len(events)}));print('PASS: original report/case IDs, one initial event and replay payload protection survived the actual API restart.')
