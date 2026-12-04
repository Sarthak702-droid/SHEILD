"""Create 100 explicitly synthetic cases through the real replay-safe API, once per stable fixture identity."""
import json,uuid
from pathlib import Path
import httpx
R=Path(__file__).resolve().parents[1];d=json.loads((R/'.runtime/demo-accounts.json').read_text())
with httpx.Client(base_url='http://127.0.0.1:4180',headers={'Origin':'http://127.0.0.1:4180'}) as c:
 login=c.post('/api/v1/session/login',json={'identifier':'reporter2@shield.demo','password':d['password']});login.raise_for_status();c.headers['X-CSRF-Token']=login.json()['data']['csrf_token']
 for n in range(100):
  uid=str(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo-fixture/v1/'+str(n)))
  r=c.post('/api/v1/reports',json={'client_report_id':uid,'site_id':str(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor A')),'observed_at':'2026-12-04T04:30:00Z','landmark_text':f'SYNTHETIC corridor exercise {n+1:03}','description':'Fictional test fixture. No measured dust or live operational response.','schema_version':1,'privacy_notice_version':'demo-1'},headers={'Idempotency-Key':uid});r.raise_for_status()
print('100 labelled synthetic fixtures accepted through the real API; replay preserves IDs.')
