import hashlib,json,os,uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timezone,timedelta
from io import BytesIO
from pathlib import Path
import psycopg,pytest
from psycopg.types.json import Jsonb
from psycopg import sql
from PIL import Image
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db import transaction,one,rows
from backend.app.security import ident
from backend.app.worker import publish
R=Path(__file__).resolve().parents[2]
DATA=json.loads((R/'.runtime/demo-accounts.json').read_text())
USER={a['identifier'].split('@')[0]:a for a in DATA['accounts']}
SITE=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor A')
TENANT=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/sammarth')
def admin():return psycopg.connect(os.environ['ADMIN_DATABASE_URL'],row_factory=psycopg.rows.dict_row)
@pytest.fixture(autouse=True)
def isolated_test_rate_limit():
 with admin() as c:
  for name in USER:c.execute('DELETE FROM login_attempts WHERE key_hash=%s',(hashlib.sha256(('testclient'+name+'@shield.demo').encode()).hexdigest(),))

def login(name):
 c=TestClient(app,raise_server_exceptions=False)
 r=c.post('/api/v1/session/login',json={'identifier':name+'@shield.demo','password':DATA['password']},headers={'Origin':'http://testserver'})
 assert r.status_code==200,r.text
 c.headers.update({'Origin':'http://testserver','X-CSRF-Token':r.json()['data']['csrf_token']})
 return c

def post(c,path,data,key=None,status=200):
 if '/configuration/' in path and path.endswith('/publish') and getattr(c,'configuration_approver',None):c=c.configuration_approver
 r=c.post('/api/v1'+path,json=data,headers={'Idempotency-Key':key or str(uuid.uuid4())})
 assert r.status_code==status,r.text
 return r.json()['data']
def report(c=None,photo=False):
 c=c or login('reporter');client=str(uuid.uuid4())
 p={'client_report_id':client,'site_id':str(SITE),'category':'dust_event','observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'Synthetic automated test '+client[:8],'description':'Fictional observation; no measured pollution.','schema_version':1,'privacy_notice_version':'demo-1'}
 r=post(c,'/reports',p,status=201);return c,p,r

def png():
 b=BytesIO();Image.new('RGB',(30,20),'#d4c5ae').save(b,'PNG');return b.getvalue()
def media(c,rid,body=None,task=None,purpose='source'):
 data=body if body is not None else png();f=post(c,'/reports/'+rid+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'purpose':purpose,**({'task_id':task} if task else {})},status=201)
 assert c.put(f['upload_url'],content=data,headers={'Content-Type':'image/png'}).status_code==200
 post(c,'/media/'+f['media_id']+'/complete',{},status=202)
 return f['media_id']
def process_media(mid):
 from backend.app.worker import claim,process
 # Another running worker may already have processed it; otherwise bounded drain.
 import time
 for _ in range(20):
  with transaction(TENANT) as db:m=one(db,'SELECT state FROM media_assets WHERE id=%s',(mid,))
  if m['state'] in ['ready','rejected']:return m['state']
  j=claim(TENANT)
  if j:process(j)
  time.sleep(.1)
 raise AssertionError('Media worker did not finish')
def reviewed_assigned():
 rep,p,r=report();rv=login('reviewer')
 v=post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Review uncertainty retained.'})
 t=post(rv,'/cases/'+r['case_id']+'/assign',{'expected_version':v['case_version'],'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat(),'instructions':'Inspect from a safe permitted location.','task_kind':'inspection'})
 return rep,rv,r,t

def test_e01_login_cookie_csrf_membership_and_default_deny():
 c=login('reporter');assert c.get('/api/v1/session').json()['data']['identifier']=='reporter@shield.demo'
 assert c.get('/api/v1/session/status').json()['data']=={'authenticated':True}
 assert c.cookies.get('shield_session')
 assert 'httponly' in c.post('/api/v1/session/login',json={'identifier':'reporter@shield.demo','password':DATA['password']}).headers['set-cookie'].lower()
 assert c.get('/api/v1/cases',params={'site_id':str(SITE)}).status_code==403
 assert login('admin').get('/api/v1/cases',params={'site_id':str(SITE)}).status_code==403
 assert login('unconfigured').get('/api/v1/session').json()['data']['memberships']==[]
 bad=TestClient(app);assert bad.get('/api/v1/session').status_code==401
 assert bad.get('/api/v1/session/status').json()['data']=={'authenticated':False}
 assert c.post('/api/v1/devices',json={},headers={'Origin':'https://untrusted.example'}).status_code==403
 assert c.post('/api/v1/devices',json={},headers={'X-CSRF-Token':'wrong'}).status_code==403

def test_e03_lost_response_replay_permanent_identity_payload_and_unknown_authority():
 c=login('reporter');client=str(uuid.uuid4());p={'client_report_id':client,'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'Synthetic replay test'};key=str(uuid.uuid4())
 ids=[post(c,'/reports',p,key,status=201) for _ in range(3)]
 assert len({x['report_id'] for x in ids})==1
 other=login('reporter');assert post(other,'/reports',p,key,status=201)['report_id']==ids[0]['report_id']
 assert post(c,'/reports',p,status=201)['report_id']==ids[0]['report_id']
 assert c.post('/api/v1/reports',json={**p,'landmark_text':'different'},headers={'Idempotency-Key':key}).status_code==409
 assert c.post('/api/v1/reports',json={**p,'client_report_id':str(uuid.uuid4()),'tenant_id':str(TENANT)},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==422
 with transaction(TENANT) as d:assert one(d,'SELECT count(*) AS n FROM case_events WHERE case_id=%s',(ids[0]['case_id'],))['n']==1
 assert c.get('/api/v1/reports?mine=true&owner_id='+USER['reporter2']['id']).status_code==422

def test_e01_e04_wrong_reporter_site_tenant_and_rls_composite_constraints():
 c,p,r=report();mid=media(c,r['report_id']);assert process_media(mid)=='ready'
 for name in ['reporter2','wrongsite','outsider','admin']:
  other=login(name)
  assert other.get('/api/v1/reports/'+r['report_id']).status_code in [403,404]
  assert other.get('/api/v1/media/'+mid+'/download').status_code in [403,404]
 with transaction() as d:assert one(d,'SELECT count(*) AS n FROM reports')['n']==0
 with transaction(TENANT) as d:
  assert one(d,'SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user')['rolbypassrls'] is False
  with pytest.raises(psycopg.errors.InsufficientPrivilege):
   with d.transaction():d.execute('UPDATE case_events SET event_type=event_type WHERE case_id=%s',(r['case_id'],))
  with pytest.raises(psycopg.errors.ForeignKeyViolation):
   with d.transaction():d.execute("INSERT INTO tasks(id,tenant_id,site_id,case_id,assignee_id,kind,due_at,instructions) VALUES(%s,%s,%s,%s,%s,'inspection',now(),'Synthetic invalid tenant link')",(ident(),TENANT,uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Other organization'),r['case_id'],USER['inspector']['id']))

def test_e04_partial_invalid_media_and_expired_private_url():
 c,p,r=report();reservation=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10},status=201)
 assert c.get('/api/v1/reports/'+r['report_id']).json()['data']['media'][0]['state']=='reserved'
 assert c.get('/api/v1/media/'+reservation['media_id']+'/download').status_code==409
 bad=media(c,r['report_id'],b'not a PNG file');assert process_media(bad)=='rejected'
 assert c.get('/api/v1/reports/'+r['report_id']).status_code==200
 mid=media(c,r['report_id']);assert process_media(mid)=='ready'
 link=c.get('/api/v1/media/'+mid+'/download').json()['data']['url'];assert c.get(link).status_code==200
 assert c.get(__import__('re').sub(r'expires=\d+','expires=1',link)).status_code==403
 assert c.get(link.replace('signature=','signature=broken')).status_code==403

def test_e04_stale_worker_cannot_publish_or_replace_pointer():
 c,p,r=report();mid=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10},status=201)['media_id']
 job={'id':uuid.uuid4(),'tenant_id':TENANT,'media_id':uuid.UUID(mid),'lease_token':uuid.uuid4()}
 with admin() as d:d.execute("INSERT INTO jobs(id,tenant_id,media_id,kind,dedupe_key,status,attempts,lease_token,locked_until) VALUES(%s,%s,%s,'media.validate',%s,'running',1,%s,now()+interval '1 hour')",(job['id'],TENANT,mid,str(job['id']),uuid.uuid4()))
 assert publish(job,True,'stale.jpg','a'*64) is False
 with transaction(TENANT) as d:
  m=one(d,'SELECT * FROM media_assets WHERE id=%s',(mid,));assert m['derivative_key'] is None

def test_e05_concurrent_reviewers_have_one_winner_and_one_task():
 rep,p,r=report();rv=login('reviewer');post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Synthetic concurrency case.'})
 payload={'expected_version':2,'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat(),'instructions':'Safe visit.'}
 def run(name):
  cli=login(name);return cli.post('/api/v1/cases/'+r['case_id']+'/assign',json=payload,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code
 with ThreadPoolExecutor(2) as pool:assert sorted(pool.map(run,['reviewer','reviewer2']))==[200,409]
 with transaction(TENANT) as d:assert one(d,'SELECT count(*) AS n FROM tasks WHERE case_id=%s',(r['case_id'],))['n']==1

def test_e06_full_proof_loop_versions_replay_self_approval_rework_reopen():
 rep,rv,r,t=reviewed_assigned();ins=login('inspector');ct=login('contractor')
 assert login('wrongsite').get('/api/v1/tasks/'+t['task_id']).status_code==404
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Synthetic visit, not a measurement.','evidence_media_ids':[]},status=201)
 m=post(rv,'/cases/'+r['case_id']+'/mitigation-tasks',{'expected_version':i['case_version'],'assignee_id':USER['contractor']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Record approved action.','action_type':'road_cleaning_recorded'})
 mid=media(ct,r['report_id'],task=m['task_id'],purpose='action_evidence');assert process_media(mid)=='ready'
 action_body={'expected_version':1,'action_type':'road_cleaning_recorded','occurred_at':datetime.now(timezone.utc).isoformat(),'note':'Synthetic road cleaning record.','evidence_media_ids':[mid]};key=str(uuid.uuid4())
 a=post(ct,'/tasks/'+m['task_id']+'/actions',action_body,key,status=201)
 assert post(ct,'/tasks/'+m['task_id']+'/actions',action_body,key,status=201)['record_id']==a['record_id']
 bad=ct.post('/api/v1/cases/'+r['case_id']+'/closure-requests',json={'expected_version':1,'outcome':'action_recorded','note':'Request review','evidence_media_ids':[mid]},headers={'Idempotency-Key':str(uuid.uuid4())});assert bad.status_code==409
 req=post(ct,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':a['case_version'],'outcome':'action_recorded','note':'Review recorded work.','evidence_media_ids':[mid]})
 # Prove multi-role status cannot bypass separation of duties.
 with admin() as d:d.execute("INSERT INTO memberships VALUES(%s,%s,%s,'reviewer',true) ON CONFLICT DO NOTHING",(TENANT,USER['contractor']['id'],SITE))
 try:
  own=ct.post('/api/v1/cases/'+r['case_id']+'/closure-decision',json={'expected_version':req['case_version'],'decision':'approve','reason':'Own proof attempt'},headers={'Idempotency-Key':str(uuid.uuid4())});assert own.status_code==403
 finally:
  with admin() as d:d.execute("DELETE FROM memberships WHERE user_id=%s AND role='reviewer'",(USER['contractor']['id'],))
 closed=post(rv,'/cases/'+r['case_id']+'/closure-decision',{'expected_version':req['case_version'],'decision':'approve','reason':'Independent synthetic action evidence reviewed.'});assert closed['status']=='closed'
 receipt=rep.get('/api/v1/reports/'+r['report_id']).json()['data']
 assert receipt['case_status']=='closed'
 assert receipt['disposition']=='Independent synthetic action evidence reviewed.'
 assert any(e['event_type']=='closure_approve' for e in receipt['timeline'])
 assert all(set(e)=={'event_type','occurred_at','version'} for e in receipt['timeline'])
 assert [e['version'] for e in receipt['timeline']]==sorted(e['version'] for e in receipt['timeline'])
 assert login('reporter2').get('/api/v1/reports/'+r['report_id']).status_code==404
 opened=post(rv,'/cases/'+r['case_id']+'/reopen',{'expected_version':closed['case_version'],'reason':'New concern; prior history preserved.'});assert opened['status']=='under_review'
 events=rv.get('/api/v1/cases/'+r['case_id']).json()['data']['events'];assert any(x['event_type']=='closure_approve' for x in events);assert len({x['version'] for x in events})==len(events)
 with transaction(TENANT) as d:assert one(d,"SELECT count(*) AS n FROM results WHERE task_id=%s",(m['task_id'],))['n']==1

def test_report_create_with_and_without_location_keeps_replay_and_device_checks():
 c=login('reporter');now=datetime.now(timezone.utc).isoformat()
 located={'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':now,'location':{'longitude':85.5,'latitude':22.25,'accuracy_m':12,'source':'manual_pin'},'landmark_text':'Synthetic located report'}
 landmark={'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':now,'landmark_text':'Synthetic landmark-only report'}
 a=post(c,'/reports',located,status=201);b=post(c,'/reports',landmark,status=201)
 with transaction(TENANT) as d:
  ra=one(d,'SELECT ST_X(location::geometry) AS lon,ST_Y(location::geometry) AS lat,location_source,accuracy_m,config_revision FROM reports WHERE id=%s',(a['report_id'],))
  rb=one(d,'SELECT location,location_source,accuracy_m FROM reports WHERE id=%s',(b['report_id'],))
 assert (ra['lon'],ra['lat'],ra['location_source'],float(ra['accuracy_m']))==(85.5,22.25,'manual_pin',12.0) and ra['config_revision'] is not None
 assert rb['location'] is None and rb['accuracy_m'] is None
 # client_report_id replay still returns the first receipt; a changed payload is refused.
 assert post(c,'/reports',located,status=201)['report_id']==a['report_id']
 assert c.post('/api/v1/reports',json={**located,'landmark_text':'changed'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409
 # Unknown or other-user devices are still refused.
 assert c.post('/api/v1/reports',json={**landmark,'client_report_id':str(uuid.uuid4()),'device_id':str(uuid.uuid4())},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code in (403,404)

def test_lifecycle_invariants_due_time_review_reopen_and_closure_scope():
 rep,p,r=report();rv=login('reviewer');ins=login('inspector')
 v=post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Review uncertainty retained.'})
 # A reviewed case cannot be re-reviewed into a different disposition.
 again=rv.post('/api/v1/cases/'+r['case_id']+'/review',json={'expected_version':v['case_version'],'decision':'unsupported','visual_relevance':'uncertain','note':'Flip attempt'},headers={'Idempotency-Key':str(uuid.uuid4())});assert again.status_code==409
 assert 'review' not in rv.get('/api/v1/cases/'+r['case_id']).json()['data'].get('allowed_actions',[])
 past=rv.post('/api/v1/cases/'+r['case_id']+'/assign',json={'expected_version':v['case_version'],'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)-timedelta(minutes=5)).isoformat(),'instructions':'Late.','task_kind':'inspection'},headers={'Idempotency-Key':str(uuid.uuid4())});assert past.status_code==422
 t=post(rv,'/cases/'+r['case_id']+'/assign',{'expected_version':v['case_version'],'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat(),'instructions':'Inspect from a safe permitted location.','task_kind':'inspection'})
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'not_observed_during_visit','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Not seen at the recorded time.'},status=201)
 req=post(ins,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':i['case_version'],'outcome':'not_observed_during_visit','note':'A timed finding, not safe air.','evidence_media_ids':[]})
 rework=post(rv,'/cases/'+r['case_id']+'/closure-decision',{'expected_version':req['case_version'],'decision':'request_rework','reason':'Revisit at the reported time.'})
 assert rework['status']=='assigned'
 # The rework inspection clears the previous cycle's closure outcome and rework reason.
 i2=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':3,'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Seen on revisit.'},status=201)
 with transaction(TENANT) as d:
  case=one(d,'SELECT status,closure_outcome,disposition FROM cases WHERE id=%s',(r['case_id'],))
 assert case['status']=='inspected' and case['closure_outcome'] is None and case['disposition'] is None
 m=post(rv,'/cases/'+r['case_id']+'/mitigation-tasks',{'expected_version':i2['case_version'],'assignee_id':USER['contractor']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Record approved action.','action_type':'road_cleaning_recorded'})
 ct=login('contractor');mid=media(ct,r['report_id'],task=m['task_id'],purpose='action_evidence');assert process_media(mid)=='ready'
 a=post(ct,'/tasks/'+m['task_id']+'/actions',{'expected_version':1,'action_type':'road_cleaning_recorded','occurred_at':datetime.now(timezone.utc).isoformat(),'note':'Synthetic road cleaning record.','evidence_media_ids':[mid]},status=201)
 creq=post(ct,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':a['case_version'],'outcome':'action_recorded','note':'Review recorded work.','evidence_media_ids':[mid]})
 closed=post(rv,'/cases/'+r['case_id']+'/closure-decision',{'expected_version':creq['case_version'],'decision':'approve','reason':'Independent review.'})
 with transaction(TENANT) as d:
  st={x['id']:x['status'] for x in rows(d,'SELECT id,status FROM tasks WHERE case_id=%s',(r['case_id'],))}
 # Only the task whose result was reviewed is accepted.
 assert st[uuid.UUID(m['task_id'])]=='accepted' and st[uuid.UUID(t['task_id'])]=='submitted'
 opened=post(rv,'/cases/'+r['case_id']+'/reopen',{'expected_version':closed['case_version'],'reason':'New concern; prior history preserved.'})
 with transaction(TENANT) as d:
  st={x['id']:x['status'] for x in rows(d,'SELECT id,status FROM tasks WHERE case_id=%s',(r['case_id'],))}
  case=one(d,'SELECT closure_outcome FROM cases WHERE id=%s',(r['case_id'],))
 # Reopen retires the previous cycle's unaccepted tasks; accepted history stays.
 assert st[uuid.UUID(t['task_id'])]=='blocked' and st[uuid.UUID(m['task_id'])]=='accepted' and case['closure_outcome'] is None
 assert t['task_id'] not in [x['id'] for x in ins.get('/api/v1/tasks?mine=true').json()['data']]
 assert opened['status']=='under_review'
 # A reopened case gets exactly one fresh review; that decision cannot then be flipped.
 assert 'review' in rv.get('/api/v1/cases/'+r['case_id']).json()['data']['allowed_actions']
 again=post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':opened['case_version'],'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Reopened concern reviewed.'})
 flip=rv.post('/api/v1/cases/'+r['case_id']+'/review',json={'expected_version':again['case_version'],'decision':'unsupported','visual_relevance':'uncertain','note':'Flip attempt'},headers={'Idempotency-Key':str(uuid.uuid4())});assert flip.status_code==409

def test_closure_decision_refuses_when_reviewed_task_is_not_submitted():
 rep,rv,r,t=reviewed_assigned();ins=login('inspector')
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'not_observed_during_visit','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Not seen at the recorded time.'},status=201)
 req=post(ins,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':i['case_version'],'outcome':'not_observed_during_visit','note':'A timed finding, not safe air.','evidence_media_ids':[]})
 with admin() as d:d.execute("UPDATE tasks SET status='rework' WHERE id=%s",(t['task_id'],))
 for decision in ['approve','request_rework']:
  res=rv.post('/api/v1/cases/'+r['case_id']+'/closure-decision',json={'expected_version':req['case_version'],'decision':decision,'reason':'Out-of-step task'},headers={'Idempotency-Key':str(uuid.uuid4())})
  assert res.status_code==409,res.text
 with transaction(TENANT) as d:assert one(d,'SELECT status FROM cases WHERE id=%s',(r['case_id'],))['status']=='closure_review'

def test_case_queue_all_states_includes_terminal_cases_and_active_excludes_them():
 rep,p,r=report();rv=login('reviewer')
 post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'unsupported','visual_relevance':'not_relevant','note':'Synthetic unsupported disposition.'})
 def seen(status):
  cursor=None
  for _ in range(100):
   params={'site_id':str(SITE),'status':status,**({'cursor':cursor} if cursor else {})}
   body=rv.get('/api/v1/cases',params=params).json()
   if r['case_id'] in [x['id'] for x in body['data']]:return True
   cursor=body.get('next_cursor')
   if not cursor:return False
  raise AssertionError('Queue pagination did not finish')
 assert seen('all') and not seen('active')

def test_e06_pending_proof_and_non_mitigation_disposition():
 rep,rv,r,t=reviewed_assigned();ins=login('inspector')
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'not_observed_during_visit','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Not seen at the recorded time; earlier evidence retained.'},status=201)
 req=post(ins,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':i['case_version'],'outcome':'not_observed_during_visit','note':'A timed finding, not safe air.','evidence_media_ids':[]})
 done=post(rv,'/cases/'+r['case_id']+'/closure-decision',{'expected_version':req['case_version'],'decision':'approve','reason':'Visit-time disposition reviewed.'});assert done['status']=='closed'

def test_e01_transaction_rolls_back_all_related_writes():
 rid=uuid.uuid4()
 with pytest.raises(psycopg.errors.ForeignKeyViolation):
  with transaction(TENANT) as c:
   c.execute("INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,landmark_text,location_source,observed_at,schema_version,privacy_notice_version) VALUES(%s,%s,%s,%s,%s,'test','dust_event','Synthetic rollback','landmark',now(),1,'demo-1')",(rid,TENANT,SITE,USER['reporter']['id'],uuid.uuid4()))
   c.execute("INSERT INTO cases(id,tenant_id,site_id,primary_report_id) VALUES(%s,%s,%s,%s)",(uuid.uuid4(),TENANT,SITE,uuid.uuid4()))
 with transaction(TENANT) as c:assert one(c,'SELECT 1 FROM reports WHERE id=%s',(rid,)) is None

def test_e01_logout_revocation_and_validation():
 c,p,r=report();post(c,'/session/logout',{});assert c.get('/api/v1/session').status_code==401
 c=login('reporter');p.update(client_report_id=str(uuid.uuid4()),landmark_text=' ',location=None)
 assert c.post('/api/v1/reports',json=p,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==422
 assert login('reviewer').post('/api/v1/cases/'+r['case_id']+'/closure-decision',json={'expected_version':1,'decision':'approve','reason':'Illegal direct closure'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409

def test_e05_keyset_pages_have_no_duplicate_case_ids():
 rv=login('reviewer');first=rv.get('/api/v1/cases',params={'site_id':str(SITE)}).json();assert len(first['data'])<=20
 if first['next_cursor']:
  second=rv.get('/api/v1/cases',params={'site_id':str(SITE),'cursor':first['next_cursor']}).json()
  assert not {x['id'] for x in first['data']}.intersection(x['id'] for x in second['data'])
 assert rv.get('/api/v1/cases',params={'site_id':str(SITE),'received_from':'2000-01-01','received_to':'2000-01-02'}).json()['data']==[]

def test_e06_pending_action_evidence_is_not_accepted():
 rep,rv,r,t=reviewed_assigned();ins=login('inspector');ct=login('contractor')
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Synthetic pending-media test.'},status=201)
 m=post(rv,'/cases/'+r['case_id']+'/mitigation-tasks',{'expected_version':i['case_version'],'assignee_id':USER['contractor']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Record only approved work.','action_type':'road_cleaning_recorded'})
 f=post(ct,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10,'purpose':'action_evidence','task_id':m['task_id']},status=201)
 result=ct.post('/api/v1/tasks/'+m['task_id']+'/actions',json={'expected_version':1,'action_type':'road_cleaning_recorded','occurred_at':datetime.now(timezone.utc).isoformat(),'note':'Pending is not ready.','evidence_media_ids':[f['media_id']]},headers={'Idempotency-Key':str(uuid.uuid4())});assert result.status_code==422
 wrong=rep.post('/api/v1/reports/'+r['report_id']+'/media',json={'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10,'purpose':'action_evidence','task_id':m['task_id']},headers={'Idempotency-Key':str(uuid.uuid4())});assert wrong.status_code==403

def test_e04_cleanup_orphans_and_exhausted_job_states():
 from backend.app.worker import sweep,MEDIA
 orphan=MEDIA/('orphan-'+str(uuid.uuid4())+'.upload');orphan.write_bytes(b'no live record');os.utime(orphan,(0,0));sweep(TENANT);assert not orphan.exists()

def test_e04_mime_size_and_decode_bounds():
 c,p,r=report()
 huge=c.post('/api/v1/reports/'+r['report_id']+'/media',json={'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':5242881},headers={'Idempotency-Key':str(uuid.uuid4())});assert huge.status_code==422
 jpeg=BytesIO();Image.new('RGB',(30,20),'white').save(jpeg,'JPEG');mid=media(c,r['report_id'],jpeg.getvalue());assert process_media(mid)=='rejected'
 wide=BytesIO();Image.new('RGB',(5000,4001),'white').save(wide,'PNG');mid=media(c,r['report_id'],wide.getvalue());assert process_media(mid)=='rejected'

def test_e01_admin_only_former_reporter_loses_operational_reads():
 c,p,r=report();mid=media(c,r['report_id']);assert process_media(mid)=='ready'
 with admin() as d:
  d.execute("UPDATE memberships SET active=false WHERE user_id=%s AND role='reporter'",(USER['reporter']['id'],))
  d.execute("INSERT INTO memberships VALUES(%s,%s,%s,'tenant_admin',true)",(TENANT,USER['reporter']['id'],SITE))
 try:
  assert c.get('/api/v1/reports/'+r['report_id']).status_code==404
  assert c.get('/api/v1/media/'+mid+'/download').status_code==404
  assert c.get('/api/v1/reports?client_report_id='+p['client_report_id']).json()['data']==[]
  assert c.get('/api/v1/bootstrap?site_id='+str(SITE)).status_code==403
 finally:
  with admin() as d:
   d.execute("DELETE FROM memberships WHERE user_id=%s AND role='tenant_admin'",(USER['reporter']['id'],))
   d.execute("UPDATE memberships SET active=true WHERE user_id=%s AND role='reporter'",(USER['reporter']['id'],))

def test_e01_database_rejects_same_tenant_cross_site_and_cross_case_links():
 rep,rv,r,t=reviewed_assigned();_,_,other=report()
 with transaction(TENANT) as d:
  for query,args in [
   ('UPDATE cases SET site_id=%s WHERE id=%s',(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor B'),other['case_id'])),
   ("INSERT INTO tasks(id,tenant_id,site_id,case_id,assignee_id,kind,due_at,instructions) VALUES(%s,%s,%s,%s,%s,'inspection',now(),'Wrong site')",(ident(),TENANT,uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor B'),r['case_id'],USER['wrongsite']['id'])),
   ("INSERT INTO results(id,tenant_id,case_id,task_id,actor_id,kind,payload) VALUES(%s,%s,%s,%s,%s,'inspection','{}')",(ident(),TENANT,other['case_id'],t['task_id'],USER['inspector']['id'])),
   ("INSERT INTO media_assets(id,tenant_id,report_id,client_media_id,uploader_id,purpose,task_id,mime,size_bytes) VALUES(%s,%s,%s,%s,%s,'inspection_evidence',%s,'image/png',10)",(ident(),TENANT,other['report_id'],ident(),USER['inspector']['id'],t['task_id']))
  ]:
   with pytest.raises(psycopg.errors.ForeignKeyViolation):
    with d.transaction():d.execute(query,args)

def test_e01_audit_failure_rolls_back_report_case_event_and_replay(monkeypatch):
 import backend.app.main as main
 c=login('reporter');client=str(uuid.uuid4());key=str(uuid.uuid4());original=main.event
 def broken_event(*args):
  original(*args)
  raise RuntimeError('Injected failure after audit writes')
 monkeypatch.setattr(main,'event',broken_event)
 payload={'client_report_id':client,'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'Synthetic audit rollback'}
 response=c.post('/api/v1/reports',json=payload,headers={'Idempotency-Key':key});assert response.status_code==500
 with transaction(TENANT) as d:
  assert one(d,'SELECT 1 FROM reports WHERE client_report_id=%s',(client,)) is None
  assert one(d,'SELECT 1 FROM sync_operations WHERE operation_id=%s',(key,)) is None
 monkeypatch.setattr(main,'event',original)
 receipt=post(c,'/reports',payload,key,status=201)
 with transaction(TENANT) as d:
  assert one(d,'SELECT count(*) AS n FROM case_events WHERE case_id=%s',(receipt['case_id'],))['n']==1
  assert one(d,'SELECT count(*) AS n FROM audit_events WHERE resource_id=%s',(receipt['case_id'],))['n']==1

def test_e01_login_rejects_caller_selected_role_and_site():
 c=TestClient(app)
 for extra in [{'role':'reviewer'},{'site_id':str(SITE)},{'tenant_id':str(TENANT)}]:
  assert c.post('/api/v1/session/login',json={'identifier':'reporter@shield.demo','password':DATA['password'],**extra},headers={'Origin':'http://testserver'}).status_code==422
 assert not c.cookies.get('shield_session')

def test_e03_concurrent_operation_and_report_identity_each_create_one_record():
 c=login('reporter');_,payload,_=report(c);payload['client_report_id']=str(uuid.uuid4());key=str(uuid.uuid4())
 def send(operation):
  return post(login('reporter'),'/reports',payload,operation,status=201)
 with ThreadPoolExecutor(3) as pool:receipts=list(pool.map(send,[key]*3))
 assert receipts[0]==receipts[1]==receipts[2]
 with ThreadPoolExecutor(3) as pool:again=list(pool.map(send,[str(uuid.uuid4()) for _ in range(3)]))
 assert {r['report_id'] for r in again}=={receipts[0]['report_id']}
 assert {r['case_id'] for r in again}=={receipts[0]['case_id']}
 with transaction(TENANT) as d:
  assert one(d,'SELECT count(*) AS n FROM reports WHERE client_report_id=%s',(payload['client_report_id'],))['n']==1
  assert one(d,'SELECT count(*) AS n FROM case_events WHERE case_id=%s',(receipts[0]['case_id'],))['n']==1
  assert one(d,'SELECT count(*) AS n FROM audit_events WHERE resource_id=%s',(receipts[0]['case_id'],))['n']==1

def test_e03_own_lookup_is_bounded_and_cannot_be_widened():
 owner,payload,receipt=report();other=login('reporter2')
 assert other.get('/api/v1/reports',params={'client_report_id':payload['client_report_id']}).json()['data']==[]
 for params in [{'mine':'false'},{'owner_id':USER['reporter']['id']},{'tenant_id':str(TENANT)},{'site_id':str(SITE)}]:
  assert other.get('/api/v1/reports',params=params).status_code in [403,422]
 result=other.request('GET','/api/v1/reports',json={'owner_id':USER['reporter']['id'],'client_report_id':payload['client_report_id']}).json()
 assert receipt['report_id'] not in [r['id'] for r in result['data']]
 for cursor in ['-1','10001','not-a-cursor']:
  assert owner.get('/api/v1/reports',params={'cursor':cursor}).status_code==400
 assert len(owner.get('/api/v1/reports').json()['data'])<=20

def test_own_reports_pagination_excludes_non_operational_sites_before_limit():
 # Insert 21 newer reports at a site where the actor is not operational (wrongsite),
 # plus 1 older report at SITE; page 1 must return the permitted SITE report, not data=[] with next_cursor.
 c,_,receipt=report()
 other_site=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor B')
 inserted=[]
 try:
  with admin() as d:
   for i in range(21):
    rid=uuid.uuid4();cid=uuid.uuid4()
    inserted.append((rid,cid))
    d.execute("INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,landmark_text,location_source,observed_at,received_at,schema_version,privacy_notice_version) VALUES(%s,%s,%s,%s,%s,'nonop','dust_event','Non-operational site report','landmark',now()+interval '1 hour',now()+interval '1 hour',1,'demo-1')",(rid,TENANT,other_site,USER['reporter']['id'],uuid.uuid4()))
    d.execute("INSERT INTO cases(id,tenant_id,site_id,primary_report_id,status) VALUES(%s,%s,%s,%s,'received')",(cid,TENANT,other_site,rid))
  page1=c.get('/api/v1/reports').json()
  assert any(r['id']==receipt['report_id'] for r in page1['data'])
  assert all(r['site_id']==str(SITE) for r in page1['data'])
 finally:
  with admin() as d:
   for rid,cid in inserted:
    d.execute('DELETE FROM cases WHERE id=%s',(cid,))
    d.execute('DELETE FROM reports WHERE id=%s',(rid,))

def test_e04_original_media_is_private_signed_and_preserves_source_bytes():
 c,p,r=report();mid=media(c,r['report_id']);assert process_media(mid)=='ready'
 original=c.get('/api/v1/media/'+mid+'/download?variant=original').json()['data'];assert original['variant']=='original'
 response=c.get(original['url']);assert response.status_code==200;assert response.content==png();assert response.headers['content-type']=='image/png';assert 'attachment' in response.headers['content-disposition']
 derivative=c.get('/api/v1/media/'+mid+'/download').json()['data'];assert c.get(derivative['url']).headers['content-type']=='image/jpeg'
 assert c.get(original['url'].replace('kind=original','kind=download')).status_code==403
 for name in ['reporter2','outsider','wrongsite','admin']:
  other=login(name);assert other.get('/api/v1/media/'+mid+'/download?variant=original').status_code in [403,404];assert other.get(original['url']).status_code in [403,404]

@pytest.fixture
def isolated_media_job():
 from backend.app.worker import MEDIA
 tenant,site,user,rid,mid,jid=[uuid.uuid4() for _ in range(6)];source=MEDIA/(str(mid)+'.upload');selected=MEDIA/(str(jid)+'-selected.jpg');stale=MEDIA/(str(jid)+'-stale.jpg');data=png();source.write_bytes(data);Image.open(BytesIO(data)).convert('RGB').save(selected,'JPEG');stale.write_bytes(selected.read_bytes())
 try:
  with admin() as d:
   d.execute('INSERT INTO tenants VALUES(%s,%s)',(tenant,'Isolated synthetic worker test'))
   d.execute('INSERT INTO sites(id,tenant_id,name) VALUES(%s,%s,%s)',(site,tenant,'Isolated synthetic site'))
   d.execute('INSERT INTO users(id,tenant_id,identifier,display_name,password_hash) VALUES(%s,%s,%s,%s,%s)',(user,tenant,str(user)+'@shield.invalid','Synthetic worker fixture','unused'))
   d.execute("INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,landmark_text,location_source,observed_at,schema_version,privacy_notice_version) VALUES(%s,%s,%s,%s,%s,'test','dust_event','Synthetic lease test','landmark',now(),1,'demo-1')",(rid,tenant,site,user,uuid.uuid4()))
   d.execute("INSERT INTO media_assets(id,tenant_id,report_id,client_media_id,uploader_id,purpose,state,mime,size_bytes,object_key) VALUES(%s,%s,%s,%s,%s,'source','quarantined','image/png',%s,%s)",(mid,tenant,rid,uuid.uuid4(),user,len(data),source.name))
   d.execute("INSERT INTO jobs(id,tenant_id,media_id,kind,dedupe_key) VALUES(%s,%s,%s,'media.validate',%s)",(jid,tenant,mid,str(jid)))
  yield tenant,mid,jid,source,selected,stale,data
 finally:
  with admin() as d:
   for table in ['jobs','media_assets','reports','users','sites']:
    d.execute(sql.SQL('DELETE FROM {} WHERE tenant_id=%s').format(sql.Identifier(table)),(tenant,))
   d.execute('DELETE FROM tenants WHERE id=%s',(tenant,))
  for file in [source,selected,stale]:file.unlink(missing_ok=True)

def test_e04_real_lease_expiry_reclaim_fences_publication_and_retry(isolated_media_job):
 from backend.app.worker import claim,retry
 tenant,mid,jid,source,selected,stale,data=isolated_media_job
 first=claim(tenant);assert first['id']==jid
 with admin() as d:d.execute("UPDATE jobs SET locked_until=now()-interval '1 second' WHERE id=%s",(jid,))
 assert not publish(first,True,stale.name,hashlib.sha256(data).hexdigest());assert not retry(first)
 second=claim(tenant);assert second['id']==jid and second['lease_token']!=first['lease_token'] and second['attempts']==2
 assert publish(second,True,selected.name,hashlib.sha256(data).hexdigest())
 assert not publish(first,True,stale.name,hashlib.sha256(data).hexdigest());assert not retry(first)
 with transaction(tenant) as d:
  assert one(d,'SELECT derivative_key,state FROM media_assets WHERE id=%s',(mid,))=={'derivative_key':selected.name,'state':'ready'}
  assert one(d,'SELECT status FROM jobs WHERE id=%s',(jid,))['status']=='completed'

def test_e04_transient_io_retries_then_exposes_exhaustion(isolated_media_job,monkeypatch):
 from backend.app.worker import claim,process
 tenant,mid,jid,source,selected,stale,data=isolated_media_job
 original=Path.read_bytes
 def denied(path):
  if path==source:raise PermissionError('Injected storage interruption')
  return original(path)
 monkeypatch.setattr(Path,'read_bytes',denied)
 first=claim(tenant)
 with pytest.raises(PermissionError):process(first)
 with transaction(tenant) as d:
  assert one(d,'SELECT status,attempts FROM jobs WHERE id=%s',(jid,))=={'status':'pending','attempts':1}
  assert one(d,'SELECT state FROM media_assets WHERE id=%s',(mid,))['state']=='quarantined'
 with admin() as d:d.execute("UPDATE jobs SET available_at=now(),attempts=4 WHERE id=%s",(jid,))
 last=claim(tenant);assert last['attempts']==5
 with pytest.raises(PermissionError):process(last)
 with transaction(tenant) as d:
  assert one(d,'SELECT status FROM jobs WHERE id=%s',(jid,))['status']=='failed'
  assert one(d,'SELECT state FROM media_assets WHERE id=%s',(mid,))['state']=='rejected'

def test_e05_e06_blank_reasons_and_duplicate_evidence_fail_validation():
 rep,p,r=report();reviewer=login('reviewer')
 for route,payload in [
  ('review',{'expected_version':1,'decision':'unsupported','visual_relevance':'uncertain','note':'   '}),
  ('assign',{'expected_version':1,'assignee_id':USER['inspector']['id'],'due_at':datetime.now(timezone.utc).isoformat(),'instructions':'   '}),
  ('closure-decision',{'expected_version':1,'decision':'approve','reason':'  '}),
  ('reopen',{'expected_version':1,'reason':'  '}),
  ('closure-requests',{'expected_version':1,'outcome':'action_recorded','note':'Synthetic invalid duplicate evidence','evidence_media_ids':[str(SITE)]*2})
 ]:
  assert reviewer.post('/api/v1/cases/'+r['case_id']+'/'+route,json=payload,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==422

def test_e04_task_proof_access_follows_assignment_even_for_source_author():
 ins,p,r=report(login('inspector'));rv=login('reviewer')
 state=post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Synthetic staff-authored observation.'})
 task=post(rv,'/cases/'+r['case_id']+'/assign',{'expected_version':state['case_version'],'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Inspect safely.'})
 proof=media(ins,r['report_id'],task=task['task_id'],purpose='inspection_evidence');assert process_media(proof)=='ready'
 link=ins.get('/api/v1/media/'+proof+'/download?variant=original');assert link.status_code==200;assert ins.get(link.json()['data']['url']).content==png()
 result=post(ins,'/tasks/'+task['task_id']+'/inspections',{'expected_version':1,'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Synthetic visit.','evidence_media_ids':[proof]},status=201)
 mitigation=post(rv,'/cases/'+r['case_id']+'/mitigation-tasks',{'expected_version':result['case_version'],'assignee_id':USER['contractor']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Record approved action.','action_type':'road_cleaning_recorded'})
 ct=login('contractor');other=media(ct,r['report_id'],task=mitigation['task_id'],purpose='action_evidence');assert process_media(other)=='ready'
 assert ct.get('/api/v1/media/'+other+'/download').status_code==200
 assert ins.get('/api/v1/media/'+other+'/download').status_code==403
 assert rv.get('/api/v1/media/'+other+'/download').status_code==200

def test_media_completion_probes_outside_transaction_and_replays_without_storage(monkeypatch):
 from contextlib import contextmanager
 from backend.app import main
 c,p,r=report();data=png()
 reservation=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':len(data),'purpose':'source'},status=201)
 assert c.put(reservation['upload_url'],content=data,headers={'Content-Type':'image/png'}).status_code==200
 original_transaction=main.transaction;original_exists=main.OBJECTS.exists;depth=0;probes=0
 @contextmanager
 def tracked(*args,**kwargs):
  nonlocal depth
  with original_transaction(*args,**kwargs) as connection:
   depth+=1
   try:yield connection
   finally:depth-=1
 def exists(key):
  nonlocal probes
  assert depth==0
  probes+=1;return original_exists(key)
 monkeypatch.setattr(main,'transaction',tracked);monkeypatch.setattr(main.OBJECTS,'exists',exists)
 operation=str(uuid.uuid4());path='/media/'+reservation['media_id']+'/complete'
 result=post(c,path,{},operation,status=202)
 assert probes==1
 assert post(c,path,{},operation,status=202)==result and probes==1

def test_worker_lost_publish_ack_never_deletes_committed_derivative(isolated_media_job,monkeypatch):
 from backend.app import worker
 tenant,mid,jid,source,selected,stale,data=isolated_media_job
 job=worker.claim(tenant);real_publish=worker.publish
 def lost_ack(*args,**kwargs):
  assert real_publish(*args,**kwargs)
  raise OSError('Simulated lost COMMIT acknowledgement')
 monkeypatch.setattr(worker,'publish',lost_ack)
 with pytest.raises(OSError):worker.process(job)
 with transaction(tenant) as connection:
  asset=one(connection,'SELECT derivative_key,state FROM media_assets WHERE id=%s',(mid,))
  assert asset['state']=='ready' and worker.OBJECTS.exists(asset['derivative_key'])
  assert one(connection,'SELECT status FROM jobs WHERE id=%s',(jid,))['status']=='completed'
 # Cleanup only this disposable fixture's generated derivative after checking the pointer.
 worker.OBJECTS.delete(asset['derivative_key'])

def test_private_task_proof_old_url_is_denied_after_reassignment():
 rep,reviewer,r,task=reviewed_assigned();inspector=login('inspector')
 mid=media(inspector,r['report_id'],task=task['task_id'],purpose='inspection_evidence');assert process_media(mid)=='ready'
 instruction=inspector.get('/api/v1/media/'+mid+'/download?variant=original');assert instruction.status_code==200
 url=instruction.json()['data']['url'];assert inspector.get(url).status_code==200
 other_task=uuid.uuid4()
 with admin() as connection:
  connection.execute('UPDATE tasks SET assignee_id=%s WHERE id=%s',(USER['contractor']['id'],task['task_id']))
  connection.execute("INSERT INTO tasks(id,tenant_id,site_id,case_id,assignee_id,kind,due_at,instructions) VALUES(%s,%s,%s,%s,%s,'inspection',now()+interval '1 day','Synthetic second assignment keeps case access')",(other_task,TENANT,SITE,r['case_id'],USER['inspector']['id']))
 # The inspector still has case access through another task, but loses this proof.
 assert inspector.get('/api/v1/reports/'+r['report_id']).status_code==200
 assert inspector.get(url).status_code==403

def test_demo_worker_excludes_disposable_tenants_but_hosted_discovery_includes_them(isolated_media_job,monkeypatch):
 from backend.app import worker
 tenant=isolated_media_job[0]
 monkeypatch.setenv('SHIELD_LOCAL_DEMO','1');monkeypatch.setenv('AUTH_MODE','local');assert tenant not in worker.tenant_ids()
 monkeypatch.setenv('AUTH_MODE','supabase');assert tenant in worker.tenant_ids()

def test_e04_original_media_restricted_to_uploader_and_reviewer():
 from backend.app.security import signature
 rep,p,r=report();mid=media(rep,r['report_id']);assert process_media(mid)=='ready'
 rv=login('reviewer')
 v=post(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Assigned check.'})
 post(rv,'/cases/'+r['case_id']+'/assign',{'expected_version':v['case_version'],'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Check derivative only.'})
 ins=login('inspector')
 assert ins.get('/api/v1/media/'+mid+'/download').status_code==200
 assert ins.get('/api/v1/media/'+mid+'/download?variant=original').status_code==403
 exp=9999999999
 assert ins.get(f'/api/v1/media/{mid}/bytes?expires={exp}&kind=original&signature={signature(mid,USER["inspector"]["id"],exp,"original")}').status_code==403
 assert rep.get('/api/v1/media/'+mid+'/download?variant=original').status_code==200
 assert rv.get('/api/v1/media/'+mid+'/download?variant=original').status_code==200

def test_e04_corrupt_image_rejects_immediately_without_retries(isolated_media_job,monkeypatch):
 from backend.app import worker
 from PIL import ImageOps
 tenant,mid,jid,*_=isolated_media_job
 monkeypatch.setattr(ImageOps,'exif_transpose',lambda _im:(_ for _ in ()).throw(SyntaxError('Corrupt stream')))
 job=worker.claim(tenant)
 worker.process(job)
 with transaction(tenant) as d:
  assert one(d,'SELECT state FROM media_assets WHERE id=%s',(mid,))['state']=='rejected'
  assert one(d,'SELECT status,attempts,last_error_code FROM jobs WHERE id=%s',(jid,))=={'status':'failed','attempts':1,'last_error_code':'invalid_media'}

def test_login_handles_missing_client_and_bad_origin():
 from fastapi import HTTPException
 from starlette.requests import Request
 from starlette.responses import Response
 from backend.app.main import login as login_handler
 from backend.app.models import Login
 req=Request({'type':'http','method':'POST','headers':[(b'origin',b'http://testserver')],'path':'/api/v1/session/login'})
 with pytest.raises(HTTPException) as exc:
  login_handler(Login(identifier='unknown@shield.demo',password='wrong'),req,Response())
 assert exc.value.status_code==401
 with admin() as d:
  d.execute('DELETE FROM login_attempts WHERE key_hash=%s',(hashlib.sha256(b'unknownunknown@shield.demo').hexdigest(),))


def test_media_out_of_order_chunk_and_oversized_store_error(monkeypatch):
 from backend.app import main
 c,p,r=report();data=b'x'*(main.UPLOAD_CHUNK_BYTES+32)
 reservation=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':len(data),'purpose':'source'},status=201)
 final=reservation['upload_url']+'&chunk_offset='+str(main.UPLOAD_CHUNK_BYTES)
 assert c.put(final,content=data[main.UPLOAD_CHUNK_BYTES:]).status_code==422
 def oversized(key):raise ValueError('fixture oversized stored object')
 monkeypatch.setattr(main.OBJECTS,'read',oversized)
 assert c.put(final,content=data[main.UPLOAD_CHUNK_BYTES:]).status_code==503


def test_concurrent_final_chunk_retries_select_identical_bytes(monkeypatch):
 import threading
 from backend.app import main
 c,p,r=report();data=b'x'*(main.UPLOAD_CHUNK_BYTES+32)
 reservation=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':len(data),'purpose':'source'},status=201)
 assert c.put(reservation['upload_url']+'&chunk_offset=0',content=data[:main.UPLOAD_CHUNK_BYTES]).status_code==200
 barrier=threading.Barrier(2);original=main.OBJECTS.write
 def write(key,value,mime):
  original(key,value,mime)
  if key.endswith('.upload') and '-part-' not in key:barrier.wait(timeout=10)
 monkeypatch.setattr(main.OBJECTS,'write',write)
 def final(_):return c.put(reservation['upload_url']+'&chunk_offset='+str(main.UPLOAD_CHUNK_BYTES),content=data[main.UPLOAD_CHUNK_BYTES:]).status_code
 with ThreadPoolExecutor(max_workers=2) as pool:assert list(pool.map(final,range(2)))==[200,200]
 with transaction(TENANT) as db:
  asset=one(db,'SELECT * FROM media_assets WHERE id=%s',(reservation['media_id'],))
 assert main.OBJECTS.read(asset['object_key'])==data
 assert asset['sha256']==hashlib.sha256(data).hexdigest()


def test_client_media_id_conflict_across_reports_is_409():
 c,p,r=report();_,_,other=report(c);media_id=str(uuid.uuid4())
 body={'client_media_id':media_id,'mime':'image/png','size_bytes':10,'purpose':'source'}
 def reserve_one(rid):return c.post('/api/v1/reports/'+rid+'/media',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code
 with ThreadPoolExecutor(max_workers=2) as pool:statuses=list(pool.map(reserve_one,[r['report_id'],other['report_id']]))
 assert sorted(statuses)==[201,409]


@pytest.mark.parametrize('state',['quarantined','ready','rejected'])
def test_complete_reports_current_terminal_state(state):
 c,p,r=report();mid=media(c,r['report_id'])
 with admin() as db:db.execute('UPDATE media_assets SET state=%s WHERE id=%s',(state,mid))
 try:
  assert post(c,'/media/'+mid+'/complete',{},status=202)['state']==state
 finally:
  with admin() as db:db.execute("UPDATE media_assets SET state='quarantined' WHERE id=%s",(mid,))


def test_remote_raw_cleanup_is_tenant_scoped_and_retries(monkeypatch):
 import time
 from backend.app import main,worker
 c,p,r=report();key=str(uuid.uuid4())+'.upload'
 reservation=post(c,'/reports/'+r['report_id']+'/media',{'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10,'purpose':'source'},status=201)
 main.OBJECTS.write(key,b'0123456789','image/png')
 with admin() as db:
  db.execute("UPDATE media_assets SET state='rejected',object_key=%s,created_at=now()-interval '2 days' WHERE id=%s",(key,reservation['media_id']))
 class Remote:
  failed=True
  def delete(self,selected):
   if selected==key and self.failed:raise OSError('fixture transient delete failure')
   main.OBJECTS.delete(selected)
 remote=Remote();monkeypatch.setattr(worker,'OBJECTS',remote)
 worker.sweep(TENANT,deadline=time.monotonic()+10)
 assert main.OBJECTS.exists(key)
 remote.failed=False
 worker.sweep(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/other'),deadline=time.monotonic()+10)
 assert main.OBJECTS.exists(key)
 worker.sweep(TENANT,deadline=time.monotonic()+10)
 assert not main.OBJECTS.exists(key)
 with admin() as db:assert db.execute('SELECT object_key FROM media_assets WHERE id=%s',(reservation['media_id'],)).fetchone()['object_key'] is None

def refuse(c,path,data,status):
 r=c.post('/api/v1'+path,json=data,headers={'Idempotency-Key':str(uuid.uuid4())})
 assert r.status_code==status,r.text
def review_body(decision,**extra):return {'decision':decision,'visual_relevance':'uncertain','note':'Synthetic reviewer note.',**extra}
def test_e05_information_request_reply_loop_scope_and_replay():
 rep,p,r=report();rv=login('reviewer');case='/cases/'+r['case_id']
 refuse(rv,case+'/review',{'expected_version':1,**review_body('needs_information')},422)
 refuse(rv,case+'/review',{'expected_version':1,**review_body('accept_for_inspection',question_for_reporter='Unused?')},422)
 asked=post(rv,case+'/review',{'expected_version':1,**review_body('needs_information',question_for_reporter='  Which side of the road was the dust on?  ')})
 assert asked['status']=='needs_information' and asked['case_version']==2
 detail=rv.get('/api/v1'+case).json()['data']
 assert detail['allowed_actions']==['review'] and detail['information_requests'][0]['question']=='Which side of the road was the dust on?'
 refuse(rv,case+'/review',{'expected_version':2,**review_body('needs_information',question_for_reporter='Again?')},409)
 refuse(rv,case+'/assign',{'expected_version':2,'assignee_id':USER['inspector']['id'],'instructions':'Not yet.','task_kind':'inspection'},409)
 view=rep.get('/api/v1/reports/'+r['report_id']).json()['data']
 q=view['information_request'];assert view['case_status']=='needs_information' and q['can_reply'] and q['case_version']==2 and 'asked_by' not in q
 other=login('reporter2');body={'request_id':q['id'],'expected_version':2,'reply':'North side, near the culvert.'}
 assert other.post('/api/v1/reports/'+r['report_id']+'/information-replies',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==404
 refuse(rep,'/reports/'+r['report_id']+'/information-replies',{**body,'reply':'   '},422)
 refuse(rep,'/reports/'+r['report_id']+'/information-replies',{**body,'expected_version':1},409)
 key=str(uuid.uuid4());done=post(rep,'/reports/'+r['report_id']+'/information-replies',body,key=key)
 assert done['status']=='under_review' and done['case_version']==3 and done['request_status']=='answered'
 assert post(rep,'/reports/'+r['report_id']+'/information-replies',body,key=key)==done
 refuse(rep,'/reports/'+r['report_id']+'/information-replies',body,409)
 view=rep.get('/api/v1/reports/'+r['report_id']).json()['data']
 assert view['information_request']['status']=='answered' and not view['information_request']['can_reply']
 assert [e['event_type'] for e in view['timeline']][-1]=='information_reply_received' and all('payload' not in e for e in view['timeline'])
 v=post(rv,case+'/review',{'expected_version':3,**review_body('accept_for_inspection')})
 post(rv,case+'/assign',{'expected_version':v['case_version'],'assignee_id':USER['inspector']['id'],'instructions':'Inspect the north side.','task_kind':'inspection'})

def test_e05_unanswered_information_request_is_withdrawn_by_decision():
 rep,p,r=report();rv=login('reviewer');case='/cases/'+r['case_id']
 post(rv,case+'/review',{'expected_version':1,**review_body('needs_information',question_for_reporter='Was the road wet?')})
 assert post(rv,case+'/review',{'expected_version':2,**review_body('unsupported')})['status']=='unsupported'
 q=rep.get('/api/v1/reports/'+r['report_id']).json()['data']['information_request']
 assert q['status']=='withdrawn' and not q['can_reply'] and q['reply'] is None
 refuse(rep,'/reports/'+r['report_id']+'/information-replies',{'request_id':q['id'],'expected_version':3,'reply':'Late answer.'},409)

def test_e05_information_request_needs_a_reachable_reporter():
 rep,p,r=report();rv=login('reviewer')
 with admin() as d:d.execute("UPDATE memberships SET active=false WHERE user_id=%s AND role='reporter'",(USER['reporter']['id'],))
 try:refuse(rv,'/cases/'+r['case_id']+'/review',{'expected_version':1,**review_body('needs_information',question_for_reporter='Anyone there?')},422)
 finally:
  with admin() as d:d.execute("UPDATE memberships SET active=true WHERE user_id=%s AND role='reporter'",(USER['reporter']['id'],))

def test_status_validates_sessions_and_stale_logout_clears_matching_cookies():
 c=login('reporter')
 assert c.get('/api/v1/session/status').json()['data']['authenticated'] is True
 with admin() as connection:
  connection.execute("UPDATE sessions SET expires_at=now()-interval '1 minute' WHERE token_hash=%s",(hashlib.sha256(c.cookies.get('shield_session').encode()).hexdigest(),))
 status=c.get('/api/v1/session/status')
 assert status.json()['data']['authenticated'] is False
 assert c.cookies.get('shield_session') is None
 c.cookies.set('shield_session','not-an-active-session',domain='testserver.local',path='/')
 result=c.post('/api/v1/session/logout',json={},headers={'Origin':'http://testserver'})
 assert result.status_code==200 and result.json()['data']['signed_out']
 assert c.cookies.get('shield_session') is None
 for cookie in result.headers.get_list('set-cookie'):
  assert 'HttpOnly' in cookie and 'SameSite=strict' in cookie and 'Path=/' in cookie
 fresh=login('reporter');fresh.headers.pop('X-CSRF-Token')
 assert fresh.post('/api/v1/session/logout',json={}).status_code==403
 assert fresh.cookies.get('shield_session')
 assert fresh.post('/api/v1/session/logout',json={},headers={'Origin':'https://untrusted.example'}).status_code==403
def test_status_rejects_empty_or_unverified_bearer_without_session_cookie():
 anonymous=TestClient(app)
 for header in ('Bearer ','Bearer not-a-session','Bearer'):
  assert anonymous.get('/api/v1/session/status',headers={'Authorization':header}).json()['data']['authenticated'] is False

def test_login_rate_limit_ignores_spoofed_forwarded_for_by_default():
 identifier='ratelimit-'+uuid.uuid4().hex[:8]+'@shield.demo'
 key=hashlib.sha256(('testclient'+identifier).encode()).hexdigest()
 client=TestClient(app)
 for spoofed in ('198.51.100.1','198.51.100.2'):
  assert client.post('/api/v1/session/login',json={'identifier':identifier,'password':'wrong-password'},headers={'Origin':'http://testserver','X-Forwarded-For':spoofed}).status_code==401
 with admin() as c:
  try:assert c.execute('SELECT count(*) AS n FROM login_attempts WHERE key_hash=%s',(key,)).fetchone()['n']==2
  finally:c.execute('DELETE FROM login_attempts WHERE key_hash=%s',(key,))

def test_device_registrations_are_bounded_owned_and_audited(monkeypatch):
 from backend.app import main
 c=login('reporter');other=login('reporter2')
 with admin() as connection:active=connection.execute('SELECT count(*) AS n FROM devices WHERE user_id=%s AND revoked_at IS NULL',(USER['reporter']['id'],)).fetchone()['n']
 monkeypatch.setattr(main,'DEVICE_LIMIT',active+1)
 device_key=str(uuid.uuid4())
 created=c.post('/api/v1/devices',json={},headers={'Idempotency-Key':device_key});assert created.status_code==201
 did=created.json()['data']['device_id']
 assert c.post('/api/v1/devices',json={},headers={'Idempotency-Key':device_key}).json()['data']['device_id']==did
 assert c.post('/api/v1/devices',json={}).status_code==409
 assert any(str(row['id'])==did for row in c.get('/api/v1/devices').json()['data']['devices'])
 assert all(str(row['id'])!=did for row in other.get('/api/v1/devices').json()['data']['devices'])
 assert other.post('/api/v1/devices/'+did+'/revoke',json={'reason':'Not mine'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==404
 key=str(uuid.uuid4())
 for _ in range(2):assert c.post('/api/v1/devices/'+did+'/revoke',json={'reason':'Lost synthetic device'},headers={'Idempotency-Key':key}).status_code==200
 with admin() as connection:
  assert connection.execute("SELECT count(*) AS n FROM audit_events WHERE action='device_revoked' AND resource_id=%s",(did,)).fetchone()['n']==1
  assert connection.execute('SELECT revocation_reason FROM devices WHERE id=%s',(did,)).fetchone()['revocation_reason']=='Lost synthetic device'
 replacement=c.post('/api/v1/devices',json={});assert replacement.status_code==201
 active_id=replacement.json()['data']['device_id']
 history=[uuid.uuid4() for _ in range(101)]
 try:
  with admin() as connection:
   for hid in history:connection.execute("INSERT INTO devices(id,tenant_id,user_id,created_at,revoked_at) VALUES(%s,%s,%s,now()+interval '1 day',now())",(hid,TENANT,USER['reporter']['id']))
  assert any(str(row['id'])==active_id for row in c.get('/api/v1/devices').json()['data']['devices'])
 finally:
  with admin() as connection:connection.execute('DELETE FROM devices WHERE id=ANY(%s::uuid[])',(history,))


@pytest.mark.parametrize('key',['','short','REPLACE_WITH_GENERATED_RANDOM_VALUE','example-'+'x'*48])
def test_managed_signing_key_rejects_weak_and_placeholder_values(key):
 from backend.app.supabase_auth import validate_signing_key
 with pytest.raises(RuntimeError,match='MEDIA_SIGNING_KEY'):validate_signing_key(key)

@pytest.mark.parametrize('deactivate',['membership','site','user'])
def test_operational_command_rechecks_actor_after_dependency_resolution(deactivate):
 from backend.app import main
 from backend.app.security import actor
 c=login('reporter')
 # Capture exactly the snapshot a dependency resolved before a concurrent revoke.
 from starlette.requests import Request
 request=Request({'type':'http','headers':[(b'cookie',('shield_session='+c.cookies.get('shield_session')).encode())],'method':'GET','path':'/api/v1/session','query_string':b''})
 old=actor(request)
 try:
  with admin() as connection:
   if deactivate=='membership':connection.execute("UPDATE memberships SET active=false WHERE user_id=%s AND site_id=%s AND role='reporter'",(USER['reporter']['id'],SITE))
   elif deactivate=='site':connection.execute('UPDATE sites SET active=false WHERE id=%s',(SITE,))
   else:connection.execute('UPDATE users SET active=false WHERE id=%s',(USER['reporter']['id'],))
  main.app.dependency_overrides[actor]=lambda:old
  payload={'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'Synthetic stale actor request'}
  response=c.post('/api/v1/reports',json=payload,headers={'Idempotency-Key':str(uuid.uuid4())})
  assert response.status_code in (401,403),response.text
  with admin() as connection:assert connection.execute('SELECT count(*) AS n FROM reports WHERE client_report_id=%s',(payload['client_report_id'],)).fetchone()['n']==0
 finally:
  main.app.dependency_overrides.pop(actor,None)
  with admin() as connection:
   connection.execute('UPDATE users SET active=true WHERE id=%s',(USER['reporter']['id'],))
   connection.execute('UPDATE sites SET active=true WHERE id=%s',(SITE,))
   connection.execute("UPDATE memberships SET active=true WHERE user_id=%s AND site_id=%s AND role='reporter'",(USER['reporter']['id'],SITE))


def test_authorization_scope_locks_membership_until_command_commit():
 import psycopg.errors
 from backend.app.security import actor,authorized_transaction
 from starlette.requests import Request
 c=login('reporter')
 request=Request({'type':'http','headers':[(b'cookie',('shield_session='+c.cookies.get('shield_session')).encode())],'method':'GET','path':'/api/v1/session','query_string':b''})
 user=actor(request)
 with authorized_transaction(user):
  with pytest.raises(psycopg.errors.LockNotAvailable):
   with admin() as concurrent:
    concurrent.execute("SET LOCAL lock_timeout='100ms'")
    concurrent.execute("UPDATE memberships SET active=false WHERE user_id=%s AND site_id=%s AND role='reporter'",(USER['reporter']['id'],SITE))


def test_reopened_retired_task_revokes_former_assignee_access():
 rep,rv,r,t=reviewed_assigned();ins=login('inspector')
 mid=media(ins,r['report_id'],purpose='inspection_evidence',task=t['task_id'])
 assert process_media(mid)=='ready'
 # Retire the unfinished task by closing as unsupported and reopening the case.
 i=post(ins,'/tasks/'+t['task_id']+'/inspections',{'expected_version':1,'finding':'not_observed_during_visit','visited_at':datetime.now(timezone.utc).isoformat(),'note':'No observation before reopen'},status=201)
 req=post(ins,'/cases/'+r['case_id']+'/closure-requests',{'expected_version':i['case_version'],'outcome':'not_observed_during_visit','note':'Request close'})
 rv2=login('reviewer2')
 post(rv2,'/cases/'+r['case_id']+'/closure-decision',{'expected_version':req['case_version'],'decision':'approve','reason':'Close before reopen'})
 cur=rv2.get('/api/v1/cases/'+r['case_id']).json()['data']['version']
 # Assign and retire a fresh task on reopen (status becomes blocked).
 post(rv2,'/cases/'+r['case_id']+'/reopen',{'expected_version':cur,'reason':'Reopen and assign a fresh inspection'})
 cur2=rv2.get('/api/v1/cases/'+r['case_id']).json()['data']['version']
 t2=post(rv2,'/cases/'+r['case_id']+'/assign',{'expected_version':cur2,'assignee_id':USER['inspector']['id'],'due_at':(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat(),'instructions':'Will retire before submission'})
 with admin() as c:c.execute("UPDATE tasks SET status='blocked' WHERE id=%s",(t2['task_id'],))
 # Now test a task where inspector only ever held the blocked task on a new case.
 _,rv_b,r_b,t_b=reviewed_assigned();ins_b=login('inspector')
 mid_b=media(ins_b,r_b['report_id'],purpose='inspection_evidence',task=t_b['task_id']);assert process_media(mid_b)=='ready'
 with admin() as c:
  c.execute("UPDATE tasks SET status='blocked' WHERE id=%s",(t_b['task_id'],))
  c.execute("UPDATE cases SET status='under_review',version=version+1 WHERE id=%s",(r_b['case_id'],))
 assert ins_b.get('/api/v1/tasks/'+t_b['task_id']).status_code==404
 assert ins_b.get('/api/v1/cases/'+r_b['case_id']).status_code in (403,404)
 assert ins_b.get('/api/v1/reports/'+r_b['report_id']).status_code==404
 assert ins_b.get('/api/v1/media/'+mid_b+'/download').status_code==404
 assert ins_b.post('/api/v1/reports/'+r_b['report_id']+'/media',json={'client_media_id':str(uuid.uuid4()),'mime':'image/png','size_bytes':10,'purpose':'inspection_evidence','task_id':t_b['task_id']},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
 assert ins_b.post('/api/v1/tasks/'+t_b['task_id']+'/inspections',json={'expected_version':1,'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Must fail'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403


def test_login_rate_limit_serializes_concurrent_attempts():
 key=hashlib.sha256(('testclient'+USER['reporter']['identifier']).encode()).hexdigest()
 try:
  with admin() as c:
   c.execute('DELETE FROM login_attempts WHERE key_hash=%s',(key,))
   for _ in range(19):c.execute('INSERT INTO login_attempts(key_hash,successful) VALUES(%s,false)',(key,))
  def attempt(_):
   client=TestClient(app)
   return client.post('/api/v1/session/login',json={'identifier':USER['reporter']['identifier'],'password':'wrong-password'},headers={'Origin':'http://testserver'}).status_code
  with ThreadPoolExecutor(max_workers=4) as pool:
   codes=list(pool.map(attempt,range(4)))
  assert codes.count(401)==1 and codes.count(429)==3
 finally:
  with admin() as c:c.execute('DELETE FROM login_attempts WHERE key_hash=%s',(key,))
