import copy,threading,uuid
from datetime import datetime,timezone,timedelta
import psycopg
import pytest
from backend.app.db import transaction
from backend.app.extensions import priority_score,cell
from backend.app.configuration import DEFAULT
from test_m0 import login,post,admin,USER,SITE,TENANT
from test_admin_p1 import sandbox,owner

def test_date_bounds_use_local_calendar_days(monkeypatch):
    from datetime import date
    from backend.app.extensions import date_bounds
    start,end=date_bounds(date(2026,12,10),date(2026,12,10),'Asia/Kolkata')
    assert start.isoformat()=='2026-12-10T00:00:00+05:30' and end.isoformat()=='2026-12-11T00:00:00+05:30'
    assert date_bounds(None,None,'Asia/Kolkata')==(None,None)
    # Without an explicit tz each midnight takes the server zone's offset for that date (DST-aware).
    import os,time as systime
    monkeypatch.delenv('SHIELD_TIMEZONE',raising=False)
    old=os.environ.get('TZ')
    try:
        os.environ['TZ']='America/New_York';systime.tzset()
        winter,_=date_bounds(date(2026,1,15),None);summer,_=date_bounds(date(2026,7,15),None)
        assert winter.utcoffset()==timedelta(hours=-5) and summer.utcoffset()==timedelta(hours=-4)
    finally:
        if old is None:os.environ.pop('TZ',None)
        else:os.environ['TZ']=old
        systime.tzset()
    from fastapi import HTTPException
    for bad in ['Not/AZone','../etc/passwd','/abs','bad\x00zone']:
        with pytest.raises(HTTPException) as e:date_bounds(date(2026,12,10),None,bad)
        assert e.value.status_code==422

def test_priority_worked_example_and_unknowns():
    r=priority_score(1,True,.8,3,12,0,'now');assert r['score']==71
    r=priority_score(None,False,None,None,12,None,'now');assert r['score'] is None and r['band']=='needs_review' and r['upper']>r['lower']
    assert cell('  =HYPERLINK("bad")').startswith("'") and cell('\t1').startswith("'")

def test_export_explicit_grant_private_snapshot_and_revocation(sandbox):
    manager=login('admin');reviewer=login('reviewer');reporter=login('reporter');other=login('reviewer2')
    day=datetime.now(timezone.utc).date().isoformat();body={'site_id':str(SITE),'received_from':day,'received_to':day}
    assert reviewer.post('/api/v1/exports',json=body).status_code==403
    grant={'site_id':str(SITE),'user_id':str(USER['reviewer']['id']),'active':True,'expected_version':0,'reason':'Synthetic explicit export approval'}
    post(manager,'/access/export-grants',grant)
    key=str(uuid.uuid4());created=post(reviewer,'/exports',body,key,status=201);route='/api/v1/exports/'+created['id'];download=reviewer.get(route);assert download.status_code==200
    assert 'reporter_id' not in download.text and 'password' not in download.text and 'identifier' not in download.text
    assert other.get(route).status_code==404 and reporter.get(route).status_code==404
    assert created==post(reviewer,'/exports',body,key,status=201)
    post(manager,'/access/export-grants',{**grant,'active':False,'expected_version':1})
    assert reviewer.get(route).status_code==403
    post(manager,'/access/export-grants',{**grant,'expected_version':2})
    with admin() as c:c.execute("UPDATE private_exports SET expires_at=now()-interval '1 second' WHERE id=%s",(created['id'],))
    assert reviewer.get(route).status_code==410
    post(manager,'/access/export-grants',{**grant,'active':False,'expected_version':3})

def test_export_snapshot_is_consistent_under_concurrent_review(sandbox):
    manager=login('admin');reviewer=login('reviewer');reviewer2=login('reviewer2');reporter=login('reporter')
    with admin() as c:
        row=c.execute('SELECT COALESCE(max(version),0) AS v FROM site_export_grants WHERE site_id=%s AND user_id=%s',(SITE,USER['reviewer']['id'])).fetchone()
        grant_version=row['v']
    grant={'site_id':str(SITE),'user_id':str(USER['reviewer']['id']),'active':True,'expected_version':grant_version,'reason':'Synthetic export consistency grant'}
    granted=False
    post(manager,'/access/export-grants',grant)
    granted=True
    try:
        created_case=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'category':'dust_event','landmark_text':'SYNTHETIC export concurrency point'},status=201)
        cid=created_case['case_id']
        detail=reviewer2.get('/api/v1/cases/'+cid).json()['data']
        entered=threading.Event()
        release=threading.Event()
        thread_error:list[BaseException]=[]
        def hold_repeatable_read():
            try:
                with transaction(TENANT,repeatable_read=True) as c:
                    case_row=c.execute('SELECT status FROM cases WHERE id=%s',(cid,)).fetchone()
                    entered.set()
                    assert release.wait(timeout=5)
                    events=c.execute('SELECT event_type FROM case_events WHERE case_id=%s ORDER BY version',(cid,)).fetchall()
                    assert case_row['status']=='received'
                    assert [e['event_type'] for e in events]==['report_received']
            except BaseException as exc:
                thread_error.append(exc)
                entered.set()
        t=threading.Thread(target=hold_repeatable_read)
        t.start()
        assert entered.wait(timeout=5)
        try:
            post(reviewer2,f'/cases/{cid}/review',{'expected_version':detail['version'],'decision':'accept_for_inspection','visual_relevance':'relevant','note':'Concurrent review commit'})
        finally:
            release.set()
        t.join(timeout=5)
        assert not t.is_alive()
        if thread_error:
            raise thread_error[0]
    finally:
        if granted:
            post(manager,'/access/export-grants',{**grant,'active':False,'expected_version':grant_version+1})

def test_optional_scope_and_preserved_direct_links(owner):
    manager=owner;reviewer=login('reviewer');reporter=login('reporter')
    ids=[]
    for i in range(3):
        p=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'category':'dust_event','location':{'longitude':85+i*.0015,'latitude':21,'accuracy_m':10},'landmark_text':'SYNTHETIC extension point'},status=201)
        ids.append(p['case_id'])
    assert reviewer.get('/api/v1/cases/'+ids[0]+'/related').status_code==404
    route='/sites/'+str(SITE)+'/configuration';current=manager.get('/api/v1'+route).json()['data'];config=copy.deepcopy(DEFAULT);config['features']={k:True for k in ['priority_rules','related_observations','observation_map','visual_cue_ai']}
    proposed=post(manager,route+'/proposals',{'expected_version':current['version'],'configuration':config,'reason':'Synthetic optional review tools'});post(manager,route+'/'+str(proposed['version'])+'/publish',{'expected_version':current['version'],'reason':'Synthetic owner approval'})
    first='/cases/'+ids[0];detail=reviewer.get('/api/v1'+first).json()['data'];second_before=reviewer.get('/api/v1/cases/'+ids[1]).json()['data']['version'];related=reviewer.get('/api/v1'+first+'/related').json()['data'];assert ids[1] in [x['id'] for x in related['candidates']] and ids[2] not in [x['id'] for x in related['candidates']]
    post(reviewer,first+'/related',{'expected_version':detail['version'],'related_case_id':ids[1],'reason':'Direct reviewed candidate only'})
    related=reviewer.get('/api/v1'+first+'/related').json()['data'];assert len(related['links'])==1
    # Linking is symmetric: both cases advance their version and record the link in their own timeline.
    assert reviewer.get('/api/v1/cases/'+ids[1]).json()['data']['version']==second_before+1
    with admin() as c:assert c.execute("SELECT count(DISTINCT case_id) FROM case_events WHERE case_id=ANY(%s::uuid[]) AND event_type='related_observation_linked'",(ids[:2],)).fetchone()['count']==2
    assert reviewer.post('/api/v1'+first+'/related',json={'expected_version':detail['version']+1,'related_case_id':ids[0],'reason':'Self link'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==422
    assert reporter.get('/api/v1'+first+'/related').status_code==403
    priority=reviewer.get('/api/v1'+first+'/priority').json()['data'];assert priority['band']=='needs_review' and priority['components']['N'] is None
    # Reviewer-verified proximity with provenance populates N even for a landmark-only report.
    landmark=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'category':'dust_event','landmark_text':'SYNTHETIC landmark-only point'},status=201)
    lv=reviewer.get('/api/v1/cases/'+landmark['case_id']).json()['data']['version']
    assert reviewer.get('/api/v1/cases/'+landmark['case_id']+'/priority').json()['data']['components']['N'] is None
    post(reviewer,'/cases/'+landmark['case_id']+'/priority',{'expected_version':lv,'verified_distance_m':100,'sensitive_place_source':'Synthetic site walk','reason':'Reviewer verified distance on site'})
    assert reviewer.get('/api/v1/cases/'+landmark['case_id']+'/priority').json()['data']['components']['N']==pytest.approx(.8)
    assert reviewer.get('/api/v1'+first+'/visual-cues').json()['data']['state']=='unavailable'
    day=datetime.now(timezone.utc).date().isoformat();mapped=reviewer.get('/api/v1/sites/'+str(SITE)+'/map?received_from='+day+'&received_to='+day);assert mapped.status_code==200 and all(float(x['uncertainty_m'])>=1600 for x in mapped.json()['data']['points'])
    # Original reports and receipts survive direct linking; no transitive merge.
    with admin() as c:assert c.execute('SELECT count(*) FROM cases WHERE id=ANY(%s::uuid[])',(ids,)).fetchone()['count']==3
    p=post(manager,route+'/proposals',{'expected_version':proposed['version'],'configuration':DEFAULT,'reason':'Restore optional defaults'});post(manager,route+'/'+str(p['version'])+'/publish',{'expected_version':proposed['version'],'reason':'Restore defaults approved'})

def test_priority_queue_rejects_cursor_drift_after_as_of(owner,monkeypatch):
    manager=owner;reviewer=login('reviewer');reviewer2=login('reviewer2');reporter=login('reporter');inspector=login('inspector')
    route='/sites/'+str(SITE)+'/configuration';current=manager.get('/api/v1'+route).json()['data']
    config=copy.deepcopy(DEFAULT);config['features']={k:True for k in ['priority_rules','related_observations']}
    proposed=post(manager,route+'/proposals',{'expected_version':current['version'],'configuration':config,'reason':'Enable priority queue pagination test'})
    published=post(manager,route+'/'+str(proposed['version'])+'/publish',{'expected_version':current['version'],'reason':'Approve priority queue pagination test'})
    try:
        base_time=datetime.now(timezone.utc)
        case_ids=[]
        for i in range(22):
            lon=85.0 if i<2 else 85.1+i*0.01
            p=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':base_time.isoformat(),'category':'dust_event','location':{'longitude':lon,'latitude':21.0,'accuracy_m':10},'landmark_text':f'SYNTHETIC queue case {i}'},status=201)
            case_ids.append(p['case_id'])

        from backend.app import extensions
        real_rows,real_one=extensions.rows,extensions.one
        queries=[]
        def counted_rows(*args,**kwargs):queries.append('rows');return real_rows(*args,**kwargs)
        def counted_one(*args,**kwargs):queries.append('one');return real_one(*args,**kwargs)
        monkeypatch.setattr(extensions,'rows',counted_rows);monkeypatch.setattr(extensions,'one',counted_one)
        queue_url=f'/api/v1/sites/{SITE}/priority-queue'
        page1=reviewer.get(queue_url).json()
        assert len(page1['data'])==20 and page1['next_cursor'] and page1['as_of']
        assert 0<len(queries)<=16, 'Queue SQL round trips must stay bounded for 22 cases'
        assert reviewer.get(queue_url,params={'cursor':page1['next_cursor']}).status_code==409
        assert reviewer.get(queue_url,params={'cursor':page1['next_cursor'],'as_of':page1['as_of']}).status_code==409

        # Worker validation changes an existing asset, without adding a case event.
        with admin() as c:
            mid=uuid.uuid4()
            rid=c.execute('SELECT primary_report_id FROM cases WHERE id=%s',(case_ids[0],)).fetchone()['primary_report_id']
            c.execute("INSERT INTO media_assets(id,tenant_id,report_id,client_media_id,uploader_id,mime,size_bytes,purpose,state,created_at) VALUES(%s,%s,%s,%s,%s,'image/png',1,'source','quarantined',%s)",(mid,TENANT,rid,uuid.uuid4(),USER['reporter']['id'],base_time))
        media_page=reviewer.get(queue_url).json()
        with admin() as c:c.execute("UPDATE media_assets SET state='ready',sha256=%s,validated_at=clock_timestamp() WHERE id=%s",('a'*64,mid))
        assert reviewer.get(queue_url,params={'cursor':media_page['next_cursor'],'as_of':media_page['as_of'],'snapshot':media_page['snapshot']}).status_code==409
        page1=reviewer.get(queue_url).json()

        # A new report received after as_of must not break frozen pagination or duplicate/omit rows.
        post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':base_time.isoformat(),'category':'dust_event','location':{'longitude':85.0,'latitude':21.0,'accuracy_m':10},'landmark_text':'SYNTHETIC post-as_of report'},status=201)
        page2_res=reviewer.get(queue_url,params={'cursor':page1['next_cursor'],'as_of':page1['as_of'],'snapshot':page1['snapshot']})
        assert page2_res.status_code==200,page2_res.text
        page2=page2_res.json()
        p1_ids=[x['id'] for x in page1['data']];p2_ids=[x['id'] for x in page2['data']]
        assert len(p2_ids)>=2 and set(p1_ids).isdisjoint(p2_ids) and page2['next_cursor'] is None

        # A report whose transaction began before as_of (received_at and its event both precede
        # as_of) but committed after page 1 is invisible to the drift query; the case-set
        # snapshot must still return 409.
        late_report_id=str(uuid.uuid4())
        late_case_id=str(uuid.uuid4())
        with admin() as c:
            c.execute("INSERT INTO reports(id,tenant_id,site_id,reporter_id,client_report_id,payload_hash,category,landmark_text,location_source,observed_at,received_at,schema_version,privacy_notice_version,config_revision) VALUES(%s,%s,%s,%s,%s,'late-commit','dust_event','SYNTHETIC late commit','landmark',%s,%s,1,'demo-1',1)",(late_report_id,TENANT,SITE,USER['reporter']['id'],str(uuid.uuid4()),base_time,base_time))
            c.execute("INSERT INTO cases(id,tenant_id,site_id,primary_report_id,status,version) VALUES(%s,%s,%s,%s,'received',1)",(late_case_id,TENANT,SITE,late_report_id))
            c.execute("INSERT INTO case_events(id,tenant_id,case_id,actor_id,event_type,version,occurred_at,payload) VALUES(%s,%s,%s,%s,'report_received',1,%s,'{}'::jsonb)",(str(uuid.uuid4()),TENANT,late_case_id,USER['reporter']['id'],base_time))
        assert reviewer.get(queue_url,params={'cursor':page1['next_cursor'],'as_of':page1['as_of'],'snapshot':page1['snapshot']}).status_code==409

        # Promoting a page-2 case after as_of must return 409 instead of silently dropping it past cursor.
        refreshed_late=reviewer.get(queue_url).json()
        promoted_id=refreshed_late['data'][-1]['id']
        detail=reviewer2.get('/api/v1/cases/'+promoted_id).json()['data']
        post(reviewer2,f'/cases/{promoted_id}/priority',{'expected_version':detail['version'],'override_band':'inspect_first','reason':'Promote page-2 case after as_of'})
        assert reviewer.get(queue_url,params={'cursor':refreshed_late['next_cursor'],'as_of':refreshed_late['as_of'],'snapshot':refreshed_late['snapshot']}).status_code==409

        # Refreshing from page 1 succeeds and surfaces the promoted case first.
        refreshed=reviewer.get(queue_url).json()
        assert refreshed['data'][0]['id']==promoted_id

        # Linking cases after as_of invalidates subsequent cursor pages.
        link_detail=reviewer2.get('/api/v1/cases/'+case_ids[0]).json()['data']
        post(reviewer2,f'/cases/{case_ids[0]}/related',{'expected_version':link_detail['version'],'related_case_id':case_ids[1],'reason':'Direct link after as_of'})
        assert reviewer.get(queue_url,params={'cursor':refreshed['next_cursor'],'as_of':refreshed['as_of'],'snapshot':refreshed['snapshot']}).status_code==409

        # Updating a case status/visual_relevance after as_of invalidates subsequent cursor pages.
        refreshed2=reviewer.get(queue_url).json()
        review_target=refreshed2['data'][-1]['id']
        review_detail=reviewer2.get('/api/v1/cases/'+review_target).json()['data']
        post(reviewer2,f'/cases/{review_target}/review',{'expected_version':review_detail['version'],'decision':'accept_for_inspection','visual_relevance':'relevant','note':'Reviewed after as_of'})
        assert reviewer.get(queue_url,params={'cursor':refreshed2['next_cursor'],'as_of':refreshed2['as_of'],'snapshot':refreshed2['snapshot']}).status_code==409

        # Completing an overdue task after as_of invalidates subsequent cursor pages.
        refreshed3=reviewer.get(queue_url).json()
        task_case_id=refreshed3['data'][0]['id']
        task_case_detail=reviewer2.get('/api/v1/cases/'+task_case_id).json()['data']
        if task_case_detail['status']=='received':
            post(reviewer2,f'/cases/{task_case_id}/review',{'expected_version':task_case_detail['version'],'decision':'accept_for_inspection','visual_relevance':'relevant','note':'Accept for overdue task test'})
            task_case_detail=reviewer2.get('/api/v1/cases/'+task_case_id).json()['data']
        assert 'assign' in task_case_detail.get('allowed_actions',[])
        # New tasks must be due in the future; simulate the passage of time to make this one overdue.
        assigned=post(reviewer2,f'/cases/{task_case_id}/assign',{'expected_version':task_case_detail['version'],'assignee_id':str(USER['inspector']['id']),'due_at':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),'instructions':'Overdue task pagination check','task_kind':'inspection'})
        with admin() as c:c.execute("UPDATE tasks SET due_at=now()-interval '1 hour' WHERE id=%s",(assigned['task_id'],))
        refreshed4=reviewer.get(queue_url).json()
        task_id=refreshed4['data'][0]['tasks'][-1]['id']
        task_obj=inspector.get('/api/v1/tasks/'+task_id).json()['data']
        post(inspector,f'/tasks/{task_id}/inspections',{'expected_version':task_obj['version'],'finding':'visible_dust_observed','visited_at':datetime.now(timezone.utc).isoformat(),'note':'Submitted after as_of'},status=201)
        assert reviewer.get(queue_url,params={'cursor':refreshed4['next_cursor'],'as_of':refreshed4['as_of'],'snapshot':refreshed4['snapshot']}).status_code==409
    finally:
        if 'mid' in locals():
            with admin() as c:c.execute('DELETE FROM media_assets WHERE id=%s',(mid,))
        restore=post(manager,route+'/proposals',{'expected_version':published['version'],'configuration':DEFAULT,'reason':'Restore defaults after priority queue test'})
        post(manager,route+'/'+str(restore['version'])+'/publish',{'expected_version':published['version'],'reason':'Restore defaults approved'})


def test_expired_exports_are_purged_in_bounded_tenant_batches(monkeypatch):
    import time
    from backend.app import worker
    from test_m0 import TENANT, SITE, USER, admin
    other_tenant=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/other')
    other_site=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Other organization')
    other_user=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/outsider')
    with admin() as c:
        for _ in range(101):
            c.execute("INSERT INTO private_exports(id,tenant_id,site_id,actor_id,filters,snapshot,expires_at) VALUES(%s,%s,%s,%s,'{}','{}',now()-interval '1 hour')",(uuid.uuid4(),TENANT,SITE,USER['reviewer']['id']))
        live=uuid.uuid4();other=uuid.uuid4()
        for eid,tenant,site,user,expiry in [(live,TENANT,SITE,USER['reviewer']['id'],"1 hour"),(other,other_tenant,other_site,other_user,"-1 hour")]:
            c.execute("INSERT INTO private_exports(id,tenant_id,site_id,actor_id,filters,snapshot,expires_at) VALUES(%s,%s,%s,%s,'{}','{}',now()+%s::interval)",(eid,tenant,site,user,expiry))
    # An elapsed media budget still permits one bounded expiry batch.
    worker.sweep(TENANT,deadline=time.monotonic()-1)
    with admin() as c:
        remaining=c.execute('SELECT id FROM private_exports WHERE id=ANY(%s)',([live,other],)).fetchall()
        assert len(remaining)==2
        assert c.execute('SELECT count(*) AS n FROM private_exports WHERE tenant_id=%s AND expires_at<=now()',(TENANT,)).fetchone()['n']>=1
    worker.sweep(TENANT,deadline=time.monotonic()-1)
    with admin() as c:assert c.execute('SELECT count(*) AS n FROM private_exports WHERE tenant_id=%s AND expires_at<=now()',(TENANT,)).fetchone()['n']==0


def test_extensions_include_request_id_and_canonical_case_link_constraint(owner):
    reviewer=login('reviewer');reporter=login('reporter')
    assert 'request_id' in reviewer.get('/api/v1/public/config').json()
    ids=[]
    for idx in range(2):
        res=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'location':{'longitude':85.38,'latitude':22.10,'accuracy_m':10,'source':'device_gps'},'landmark_text':f'SYNTHETIC canonical link {idx}'},status=201)
        ids.append(res['case_id'])
    detail=reviewer.get('/api/v1/cases/'+ids[0]).json()['data']
    # Enable related_observations and verify request_id + DB canonical uniqueness
    route=f'/sites/{SITE}/configuration'
    cur=owner.get('/api/v1'+route).json()['data']
    cfg=copy.deepcopy(cur['configuration']);cfg['features']['related_observations']=True
    prop=post(owner,route+'/proposals',{'expected_version':cur['version'],'configuration':cfg,'reason':'Canonical link test'})
    post(owner.configuration_approver,route+'/'+str(prop['version'])+'/publish',{'expected_version':cur['version'],'reason':'Approve canonical link test'})
    try:
        rel_res=reviewer.get('/api/v1/cases/'+ids[0]+'/related')
        assert rel_res.status_code==200 and rel_res.json().get('request_id')
        link_res=reviewer.post('/api/v1/cases/'+ids[0]+'/related',json={'related_case_id':ids[1],'expected_version':detail['version'],'reason':'Canonical link test'},headers={'Idempotency-Key':str(uuid.uuid4())})
        assert link_res.status_code==200 and link_res.json().get('request_id')
        with admin() as c:
            with pytest.raises(psycopg.errors.UniqueViolation):
                with c.transaction():
                    c.execute('INSERT INTO case_links(id,tenant_id,site_id,case_id,related_case_id,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(str(uuid.uuid4()),TENANT,SITE,ids[1],ids[0],USER['reviewer']['id'],'Reverse duplicate'))
    finally:
        cur2=owner.get('/api/v1'+route).json()['data']
        restore=post(owner,route+'/proposals',{'expected_version':cur2['version'],'configuration':DEFAULT,'reason':'Restore defaults'})
        post(owner.configuration_approver,route+'/'+str(restore['version'])+'/publish',{'expected_version':cur2['version'],'reason':'Approve restore'})


def test_export_quota_blocks_repeated_and_concurrent_snapshots(sandbox):
    manager=login('admin');reviewer=login('reviewer')
    with admin() as c:
        c.execute('DELETE FROM private_exports WHERE tenant_id=%s',(TENANT,))
        row=c.execute('SELECT COALESCE(max(version),0) AS v FROM site_export_grants WHERE site_id=%s AND user_id=%s',(SITE,USER['reviewer']['id'])).fetchone()
        v=row['v']
        cur=c.execute('SELECT active FROM site_export_grants WHERE site_id=%s AND user_id=%s AND version=%s',(SITE,USER['reviewer']['id'],v)).fetchone()
    if not cur or not cur['active']:
        post(manager,'/access/export-grants',{'site_id':str(SITE),'user_id':str(USER['reviewer']['id']),'active':True,'expected_version':v,'reason':'Quota check grant'})
        v+=1
    day=datetime.now(timezone.utc).date().isoformat();body={'site_id':str(SITE),'received_from':day,'received_to':day}
    try:
        with admin() as c:
            for _ in range(9):
                c.execute("INSERT INTO private_exports(id,tenant_id,site_id,actor_id,filters,snapshot,expires_at) VALUES(%s,%s,%s,%s,'{}','[]',now()+interval '15 minutes')",(uuid.uuid4(),TENANT,SITE,USER['reviewer']['id']))
        from concurrent.futures import ThreadPoolExecutor
        def make_export(_):
            return login('reviewer').post('/api/v1/exports',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses=list(pool.map(make_export,range(2)))
        assert sorted(statuses)==[201,429]
        with admin() as c:
            c.execute("UPDATE private_exports SET expires_at=now()-interval '1 second' WHERE tenant_id=%s AND actor_id=%s",(TENANT,USER['reviewer']['id']))
        post(reviewer,'/exports',body,status=201)
    finally:
        with admin() as c:c.execute('DELETE FROM private_exports WHERE tenant_id=%s',(TENANT,))
        post(manager,'/access/export-grants',{'site_id':str(SITE),'user_id':str(USER['reviewer']['id']),'active':False,'expected_version':v,'reason':'Cleanup quota check'})
