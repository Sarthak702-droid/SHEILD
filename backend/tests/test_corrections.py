import copy,uuid
from datetime import datetime,timezone
import psycopg,pytest
from backend.app.db import transaction
from test_m0 import login,post,admin,USER,SITE,TENANT
from test_admin_p1 import owner,sandbox

def test_correction_preserves_original_and_updates_scoped_spatial_context(owner):
    manager=owner;reviewer=login('reviewer');reporter=login('reporter');route='/sites/'+str(SITE)+'/configuration'
    prior=manager.get('/api/v1'+route).json()['data'];cfg=copy.deepcopy(prior['configuration']);cfg['features'].update(priority_rules=True,related_observations=True,observation_map=True)
    proposed=post(manager,route+'/proposals',{'expected_version':prior['version'],'configuration':cfg,'reason':'Synthetic correction spatial tools'})
    published=post(manager,route+'/'+str(proposed['version'])+'/publish',{'expected_version':prior['version'],'reason':'Independent correction tool approval'})
    try:
        def report(lon):return post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'SYNTHETIC correction provenance','location':{'longitude':lon,'latitude':21,'accuracy_m':10}},status=201)
        first,second=report(85),report(85.02);cid=first['case_id'];rid=first['report_id'];path='/cases/'+cid
        before=reporter.get('/api/v1/reports/'+rid).json()['data']
        assert second['case_id'] not in [x['id'] for x in reviewer.get('/api/v1'+path+'/related').json()['data']['candidates']]
        body={'expected_version':1,'longitude':85.02,'latitude':21,'accuracy_m':12,'reason':'Synthetic landmark checked against a reviewed corridor plan'};key=str(uuid.uuid4())
        corrected=post(reviewer,path+'/location-correction',body,key,status=201)
        assert post(reviewer,path+'/location-correction',body,key,status=201)==corrected
        assert reviewer.post('/api/v1'+path+'/location-correction',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409
        assert reporter.post('/api/v1'+path+'/location-correction',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
        assert login('outsider').get('/api/v1'+path+'/location-corrections').status_code==404
        after=reporter.get('/api/v1/reports/'+rid).json()['data']
        assert (after['location'],after['accuracy_m'],after['location_source'])==(before['location'],before['accuracy_m'],before['location_source'])
        assert len(after['location_corrections'])==1 and after['location_corrections'][0]['id']==corrected['id']
        assert 'reason' not in after['location_corrections'][0]
        assert reviewer.get('/api/v1'+path+'/location-corrections').json()['data'][0]['reason']==body['reason']
        assert reporter.get('/api/v1'+path+'/location-corrections').status_code==403
        related=reviewer.get('/api/v1'+path+'/related').json()['data']['candidates'];candidate=next(x for x in related if x['id']==second['case_id']);assert candidate['distance_m']==0 and candidate['source_correction_id']==corrected['id']
        priority=reviewer.get('/api/v1'+path+'/priority').json()['data'];assert priority['location_correction_id']==corrected['id']
        day=datetime.now(timezone.utc).date().isoformat();mapped=reviewer.get(f'/api/v1/sites/{SITE}/map?received_from={day}&received_to={day}&tz=UTC').json()['data']['points'];point=next(x for x in mapped if x['id']==cid);assert point['longitude']==85.02 and point['uncertainty_m']>=1600 and point['correction_id']==corrected['id']
        with pytest.raises(psycopg.errors.UniqueViolation) as duplicate_case:
            with admin() as c:c.execute('INSERT INTO cases(id,tenant_id,site_id,primary_report_id) SELECT %s,tenant_id,site_id,primary_report_id FROM cases WHERE id=%s',(uuid.uuid4(),cid))
        assert 'primary_report_id' in duplicate_case.value.diag.constraint_name
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with transaction(TENANT) as c:c.execute('UPDATE location_corrections SET reason=%s WHERE id=%s',('No rewrite',corrected['id']))
        with pytest.raises(psycopg.errors.ForeignKeyViolation):
            with admin() as c:c.execute('INSERT INTO location_corrections(id,tenant_id,site_id,case_id,report_id,actor_id,case_version,corrected_location,reason) SELECT %s,tenant_id,site_id,id,%s,%s,999,ST_SetSRID(ST_MakePoint(85,21),4326)::geography,%s FROM cases WHERE id=%s',(uuid.uuid4(),second['report_id'],USER['reviewer']['id'],'Mismatched report must fail',cid))
    finally:
        current=manager.get('/api/v1'+route).json()['data']['version'];restore=post(manager,route+'/proposals',{'expected_version':current,'configuration':prior['configuration'],'reason':'Restore correction fixture configuration'});post(manager,route+'/'+str(restore['version'])+'/publish',{'expected_version':current,'reason':'Independent fixture restoration'})


def test_information_creation_requires_pilot_approval_but_existing_reply_stays_reachable(monkeypatch):
    from backend.app import main
    reviewer=login('reviewer');reporter=login('reporter')
    first=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'SYNTHETIC pilot approval gate'},status=201)
    path='/cases/'+first['case_id']+'/review';body={'expected_version':1,'decision':'needs_information','visual_relevance':'uncertain','note':'Synthetic clarification','question_for_reporter':'Which landmark did you mean?'}
    monkeypatch.setattr(main,'LOCAL',False);monkeypatch.delenv('SHIELD_PILOT_INFORMATION_APPROVED',raising=False)
    assert reviewer.post('/api/v1'+path,json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
    monkeypatch.setenv('SHIELD_PILOT_INFORMATION_APPROVED','1')
    result=post(reviewer,path,body)
    monkeypatch.delenv('SHIELD_PILOT_INFORMATION_APPROVED')
    post(reporter,'/reports/'+first['report_id']+'/information-replies',{'expected_version':result['case_version'],'request_id':result['information_request_id'],'reply':'Synthetic clarifying landmark'})
    assert reporter.get('/api/v1/reports/'+first['report_id']).json()['data']['case_status']=='under_review'


def test_priority_uses_one_location_snapshot_and_expires_old_verified_distance(owner,monkeypatch):
    from backend.app import extensions
    manager=owner;reviewer=login('reviewer');other=login('reviewer2');reporter=login('reporter');route='/sites/'+str(SITE)+'/configuration'
    prior=manager.get('/api/v1'+route).json()['data'];cfg=copy.deepcopy(prior['configuration']);cfg['features']['priority_rules']=True
    proposed=post(manager,route+'/proposals',{'expected_version':prior['version'],'configuration':cfg,'reason':'Synthetic snapshot regression'})
    post(manager,route+'/'+str(proposed['version'])+'/publish',{'expected_version':prior['version'],'reason':'Independent snapshot approval'})
    place=uuid.uuid4()
    try:
        with admin() as c:c.execute("INSERT INTO sensitive_places(id,tenant_id,site_id,name,kind,location,source,verified,verified_at) VALUES(%s,%s,%s,'Synthetic revision landmark','other',ST_SetSRID(ST_MakePoint(-30,15),4326)::geography,'Synthetic coordinate plan',true,now())",(place,TENANT,SITE))
        receipt=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'SYNTHETIC priority snapshot','location':{'longitude':-30,'latitude':15,'accuracy_m':10}},status=201)
        path='/cases/'+receipt['case_id'];post(reviewer,path+'/priority',{'expected_version':1,'verified_distance_m':100,'sensitive_place_source':'Synthetic plan at original position','reason':'Synthetic original verification'})
        original_rows=extensions.rows;corrected={}
        def concurrent_correction(c,query,args=()):
            result=original_rows(c,query,args)
            if 'SELECT id,site_id,location,accuracy_m,received_at,observed_at,correction_id FROM effective_report_locations' in query and not corrected:
                corrected.update(post(other,path+'/location-correction',{'expected_version':2,'longitude':-29.9,'latitude':15,'accuracy_m':None,'reason':'Synthetic corrected position after initial read'},status=201))
            return result
        monkeypatch.setattr(extensions,'rows',concurrent_correction)
        snapshot=reviewer.get('/api/v1'+path+'/priority').json()['data']
        assert snapshot['location_correction_id'] is None
        assert snapshot['suggested_sensitive']['distance_m']==0
        assert snapshot['components']['N']==pytest.approx(.8)
        current=reviewer.get('/api/v1'+path+'/priority').json()['data']
        assert current['location_correction_id']==corrected['id']
        assert current['suggested_sensitive']['distance_m']>1000
        assert current['components']['N'] is None and current['verified_distance_stale'] is True
        post(reviewer,path+'/priority',{'expected_version':3,'verified_distance_m':100,'sensitive_place_source':'Synthetic plan at corrected position','reason':'Synthetic corrected verification'})
        verified=reviewer.get('/api/v1'+path+'/priority').json()['data']
        assert verified['components']['N']==pytest.approx(.8) and verified['verified_distance_stale'] is False
        assert verified['history'][0]['inputs']['location_correction_id']==corrected['id']
    finally:
        with admin() as c:c.execute('DELETE FROM sensitive_places WHERE id=%s',(place,))
        current=manager.get('/api/v1'+route).json()['data']['version'];restore=post(manager,route+'/proposals',{'expected_version':current,'configuration':prior['configuration'],'reason':'Restore snapshot fixture configuration'});post(manager,route+'/'+str(restore['version'])+'/publish',{'expected_version':current,'reason':'Independent fixture restoration'})
