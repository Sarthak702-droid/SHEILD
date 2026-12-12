import copy,os,uuid
from urllib.parse import urlsplit
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app import invitations,supabase_auth
from backend.app.configuration import DEFAULT
from backend.app.security import KEY
from test_m0 import login,post,admin,USER,SITE,TENANT

@pytest.fixture
def sandbox():
    if not urlsplit(os.environ['ADMIN_DATABASE_URL']).path.startswith('/shield_access_check_'):
        pytest.skip('P1 mutation checks require scripts/check_access.py disposable database.')
    yield

@pytest.fixture
def owner(sandbox):
    # Configuration fixtures use two real accounts. Direct client.post remains
    # available for explicit self-approval denial tests.
    with admin() as c:
        for name in ['admin','reviewer2']:
            c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(TENANT,SITE,USER[name]['id']))
    coordinator=login('admin')
    coordinator.configuration_approver=login('reviewer2')
    yield coordinator
    with admin() as c:
        c.execute('DELETE FROM site_config_owners WHERE user_id=ANY(%s::uuid[])',([USER['admin']['id'],USER['reviewer2']['id']],))


def test_configuration_proposal_owner_approval_immutable_history_and_old_revision(owner):
    route='/sites/'+str(SITE)+'/configuration'
    current=owner.get('/api/v1'+route).json()['data'];base=current['version']
    config=copy.deepcopy(DEFAULT);config['categories']=[{'code':'p1_custom','label':'Custom approved observation'}];config['action_types']=[{'code':'p1_action','label':'Approved custom action'}];config['inspection_due_hours']=12
    key=str(uuid.uuid4());body={'expected_version':base,'configuration':config,'reason':'Synthetic P1 configuration'}
    proposal=post(owner,route+'/proposals',body,key);assert post(owner,route+'/proposals',body,key)==proposal
    reporter=login('reporter')
    assert reporter.get('/api/v1/bootstrap?site_id='+str(SITE)).json()['data']['config_revision']==base
    assert login('reviewer').post('/api/v1'+route+'/'+str(proposal['version'])+'/publish',json={'expected_version':base,'reason':'Unauthorized'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
    published=post(owner,route+'/'+str(proposal['version'])+'/publish',{'expected_version':base,'reason':'Site owner approval'})
    bootstrap=reporter.get('/api/v1/bootstrap?site_id='+str(SITE)).json()['data'];assert bootstrap['categories']==['p1_custom'];assert bootstrap['config_revision']==published['version']
    def report(category,revision=None):
        data={'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':'2026-12-05T00:00:00Z','landmark_text':'SYNTHETIC P1 offline policy','category':category}
        if revision:data['config_revision']=revision
        return reporter.post('/api/v1/reports',json=data,headers={'Idempotency-Key':str(uuid.uuid4())})
    # Current choices resolve latest; canonical pre-revision offline clients retain v1.
    legacy=report('dust_event');assert legacy.status_code==201
    with admin() as c:assert c.execute('SELECT config_revision FROM reports WHERE id=%s',(legacy.json()['data']['report_id'],)).fetchone()['config_revision']==1
    unversioned=report('p1_custom');assert unversioned.status_code==201,unversioned.text
    with admin() as c:assert c.execute('SELECT config_revision FROM reports WHERE id=%s',(unversioned.json()['data']['report_id'],)).fetchone()['config_revision']==published['version']
    assert report('p1_custom',published['version']).status_code==201
    retry={'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':'2026-12-05T00:00:00Z','landmark_text':'SYNTHETIC P1 retry','category':'p1_custom'};retry_key=str(uuid.uuid4())
    first=reporter.post('/api/v1/reports',json=retry,headers={'Idempotency-Key':retry_key});assert first.status_code==201
    assert report('forged_category',published['version']).status_code==422
    assert owner.post('/api/v1'+route+'/proposals',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409
    # Restore defaults via another genuine revision, retaining both old snapshots.
    current=published['version'];restore=post(owner,route+'/proposals',{'expected_version':current,'configuration':DEFAULT,'reason':'Restore synthetic test defaults'})
    post(owner,route+'/'+str(restore['version'])+'/publish',{'expected_version':current,'reason':'Owner approved restored defaults'})
    assert report('p1_custom',published['version']).status_code==201
    assert report('p1_custom').status_code==422
    # Retrying an accepted report after a later publication replays its receipt (#31).
    for key in (retry_key,str(uuid.uuid4())):
        again=reporter.post('/api/v1/reports',json=retry,headers={'Idempotency-Key':key})
        assert again.status_code==201,again.text;assert again.json()['data']['report_id']==first.json()['data']['report_id']


def test_admin_without_explicit_owner_cannot_publish_and_wrong_site_is_denied(sandbox):
    manager=login('admin');route='/sites/'+str(SITE)+'/configuration'
    current=manager.get('/api/v1'+route).json()['data']['version']
    draft=post(manager,route+'/proposals',{'expected_version':current,'configuration':DEFAULT,'reason':'Requires distinct ownership grant'})
    assert manager.post('/api/v1'+route+'/'+str(draft['version'])+'/publish',json={'expected_version':current,'reason':'No owner grant'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
    assert login('reporter').get('/api/v1'+route).status_code==403
    assert manager.get('/api/v1/sites/'+str(uuid.uuid4())+'/configuration').status_code==403


def test_invitation_send_replay_verified_acceptance_and_no_metadata_grants(sandbox,monkeypatch):
    manager=login('admin');email='p1-'+uuid.uuid4().hex+'@example.invalid';provider=uuid.uuid4();calls=[]
    monkeypatch.setattr(invitations,'provider_invite',lambda recipient:(calls.append(recipient) or str(provider),'sent',None))
    body={'site_id':str(SITE),'email':email,'display_name':'Synthetic recipient','role':'contractor','reason':'Scoped invitation acceptance'}
    key=str(uuid.uuid4());created=post(manager,'/access/invitations',body,key,status=201)
    assert post(manager,'/access/invitations',body,key,status=201)['id']==created['id']
    send_key=str(uuid.uuid4());sent=post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Explicit initial delivery'},send_key)
    assert sent['status']=='sent'
    assert post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Explicit initial delivery'},send_key)['status']=='sent'
    assert calls==[email]
    identity={'email':email,'user_id':provider,'session_id':uuid.uuid4()}
    monkeypatch.setattr(invitations,'invitee',lambda request:identity)
    recipient=TestClient(app,raise_server_exceptions=False);recipient.headers['Origin']='http://testserver'
    preview=recipient.get('/api/v1/invitations/preview').json()['data']
    acceptance={'invitation_reference':preview['invitation_reference']}
    assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==403
    recipient.headers['X-CSRF-Token']=supabase_auth.csrf_for(identity['session_id'],KEY)
    assert recipient.get('/api/v1/invitations/preview').json()['data']['role']=='contractor'
    assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==200
    assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==200
    with admin() as c:
        profile=c.execute('SELECT * FROM users WHERE identifier=%s',(email,)).fetchone()
        assert profile['auth_user_id']==provider
        assert c.execute('SELECT role FROM memberships WHERE user_id=%s',(profile['id'],)).fetchone()['role']=='contractor'
        assert c.execute('SELECT count(*) AS n FROM membership_changes WHERE user_id=%s',(profile['id'],)).fetchone()['n']==1


def test_revoked_or_wrong_recipient_invitation_cannot_be_claimed(sandbox,monkeypatch):
    manager=login('admin');email='p1-'+uuid.uuid4().hex+'@example.invalid';provider=uuid.uuid4()
    monkeypatch.setattr(invitations,'provider_invite',lambda email:(str(provider),'sent',None))
    created=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Revoked recipient','role':'reporter','reason':'Synthetic revocation'},status=201)
    sent=post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Send once'})
    identity={'email':email,'user_id':uuid.uuid4(),'session_id':uuid.uuid4()};monkeypatch.setattr(invitations,'invitee',lambda request:identity)
    client=TestClient(app);assert client.get('/api/v1/invitations/preview').status_code==403
    post(manager,'/access/invitations/'+created['id']+'/revoke',{'expected_version':sent['version'],'reason':'Do not grant access'})
    identity['user_id']=provider
    assert client.get('/api/v1/invitations/preview').status_code==403
    assert login('reporter').post('/api/v1/access/invitations',json={'site_id':str(SITE),'email':email,'display_name':'X','role':'reviewer','reason':'Forged'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403


def test_invitations_do_not_enumerate_other_tenants_and_expiry_is_superseded(sandbox):
 manager=login('admin')
 body={'site_id':str(SITE),'email':'outsider@shield.demo','display_name':'Synthetic cross-tenant invite','role':'reporter','reason':'Tenant-scoped invitation check'}
 created=post(manager,'/access/invitations',body,status=201)
 with admin() as connection:connection.execute("UPDATE invitations SET expires_at=now()-interval '1 hour' WHERE id=%s",(created['id'],))
 replacement=post(manager,'/access/invitations',body,status=201)
 assert replacement['id']!=created['id']
 with admin() as connection:
  assert connection.execute('SELECT status FROM invitations WHERE id=%s',(created['id'],)).fetchone()['status']=='revoked'
  assert connection.execute("SELECT count(*) AS n FROM invitation_events WHERE invitation_id=%s AND action='invitation_expired'",(created['id'],)).fetchone()['n']==1


def test_invitation_acceptance_records_accepting_actor(sandbox,monkeypatch):
 manager=login('admin');email='actor-'+uuid.uuid4().hex+'@example.invalid';provider=uuid.uuid4()
 monkeypatch.setattr(invitations,'provider_invite',lambda recipient:(str(provider),'sent',None))
 created=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Synthetic accepting actor','role':'reporter','reason':'Verify acceptance attribution'},status=201)
 post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Deliver once'})
 identity={'email':email,'user_id':provider,'session_id':uuid.uuid4()};monkeypatch.setattr(invitations,'invitee',lambda request:identity)
 recipient=TestClient(app);recipient.headers.update({'Origin':'http://testserver','X-CSRF-Token':supabase_auth.csrf_for(identity['session_id'],KEY)})
 assert recipient.post('/api/v1/invitations/accept',json={'invitation_reference':recipient.get('/api/v1/invitations/preview').json()['data']['invitation_reference']}).status_code==200
 with admin() as connection:
  accepting=connection.execute('SELECT id FROM users WHERE auth_user_id=%s',(provider,)).fetchone()['id']
  event=connection.execute("SELECT actor_id FROM invitation_events WHERE invitation_id=%s AND action='invitation_accepted'",(created['id'],)).fetchone()
  assert event['actor_id']==accepting


def test_admin_rotation_does_not_strand_sent_invitation(sandbox,monkeypatch):
 manager=login('admin');email='rotation-'+uuid.uuid4().hex+'@example.invalid';provider=uuid.uuid4()
 monkeypatch.setattr(invitations,'provider_invite',lambda recipient:(str(provider),'sent',None))
 created=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Synthetic rotated invite','role':'reporter','reason':'Verify administrator handover'},status=201)
 sent=post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Deliver before rotation'})
 identity={'email':email,'user_id':provider,'session_id':uuid.uuid4()};monkeypatch.setattr(invitations,'invitee',lambda request:identity)
 try:
  with admin() as connection:
   connection.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,'tenant_admin') ON CONFLICT(user_id,site_id,role) DO UPDATE SET active=true",(TENANT,USER['reviewer2']['id'],SITE))
   connection.execute("UPDATE memberships SET active=false WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['admin']['id'],SITE))
  recipient=TestClient(app)
  # Once the issuing admin loses authority, pending invitations cannot be accepted until reauthorized.
  assert recipient.get('/api/v1/invitations/preview').status_code==403
  replacement=login('reviewer2')
  post(replacement,'/access/invitations/'+created['id']+'/reauthorize',{'expected_version':sent['version'],'reason':'Handover reauthorization after rotation'})
  assert recipient.get('/api/v1/invitations/preview').status_code==200
 finally:
  with admin() as connection:
   connection.execute("UPDATE memberships SET active=true WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['admin']['id'],SITE))
   connection.execute("DELETE FROM memberships WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['reviewer2']['id'],SITE))
def test_configuration_self_approval_and_proposal_disposition(owner):
 route='/sites/'+str(SITE)+'/configuration';current=owner.get('/api/v1'+route).json()['data']
 proposal=post(owner,route+'/proposals',{'expected_version':current['version'],'configuration':DEFAULT,'reason':'Synthetic independent approval requirement'})
 body={'expected_version':current['version'],'reason':'Self approval must be denied'}
 assert owner.post('/api/v1'+route+'/'+str(proposal['version'])+'/publish',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
 outcome=post(owner,route+'/'+str(proposal['version'])+'/decision',{'expected_version':current['version'],'decision':'withdrawn','reason':'Withdraw synthetic proposal'})
 assert outcome['status']=='withdrawn'
 assert owner.configuration_approver.post('/api/v1'+route+'/'+str(proposal['version'])+'/publish',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409
 fetched=owner.get('/api/v1'+route).json()['data']
 assert next(item for item in fetched['proposals'] if item['version']==proposal['version'])['status']=='withdrawn'


def test_owner_management_blocks_self_designation_and_final_owner_removal(sandbox):
 manager=login('admin');route='/sites/'+str(SITE)+'/configuration/owners';target=USER['reporter2']['id']
 assert manager.post('/api/v1'+route,json={'user_id':USER['admin']['id'],'active':True,'expected_version':0,'reason':'Self designation denied'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
 created=post(manager,route,{'user_id':target,'active':True,'expected_version':0,'reason':'Designate a separate owner'})
 try:
  denied=manager.post('/api/v1'+route,json={'user_id':target,'active':False,'expected_version':created['version'],'reason':'Do not strand this site'},headers={'Idempotency-Key':str(uuid.uuid4())})
  assert denied.status_code==409 and 'final owner' in denied.json()['detail']
  with admin() as c:assert c.execute('SELECT reason FROM site_config_owner_changes WHERE user_id=%s ORDER BY created_at DESC LIMIT 1',(target,)).fetchone()['reason']=='Designate a separate owner'
 finally:
  with admin() as c:c.execute('DELETE FROM site_config_owners WHERE site_id=%s AND user_id=%s',(SITE,target))


def test_acceptance_stays_bound_to_the_previewed_tenant_after_a_newer_invitation(sandbox,monkeypatch):
    manager=login('admin');email='preview-'+uuid.uuid4().hex+'@example.invalid';provider=uuid.uuid4()
    monkeypatch.setattr(invitations,'provider_invite',lambda email:(str(provider),'sent',None))
    a=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Synthetic preview recipient','role':'contractor','reason':'Synthetic first invitation'},status=201)
    post(manager,'/access/invitations/'+a['id']+'/send',{'expected_version':1,'reason':'Synthetic first delivery'})
    identity={'email':email,'user_id':provider,'session_id':uuid.uuid4()};monkeypatch.setattr(invitations,'invitee',lambda request:identity)
    recipient=TestClient(app);recipient.headers.update({'Origin':'http://testserver','X-CSRF-Token':supabase_auth.csrf_for(identity['session_id'],KEY)})
    first=recipient.get('/api/v1/invitations/preview').json()['data'];reference=first['invitation_reference']
    with admin() as c:
        other=c.execute("SELECT tenant_id,site_id FROM memberships WHERE user_id=%s AND role='reviewer' LIMIT 1",(USER['outsider']['id'],)).fetchone()
        existing=c.execute("SELECT 1 FROM memberships WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['outsider']['id'],other['site_id'])).fetchone()
        c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,'tenant_admin') ON CONFLICT DO NOTHING",(other['tenant_id'],USER['outsider']['id'],other['site_id']))
    try:
        second_manager=login('outsider')
        b=post(second_manager,'/access/invitations',{'site_id':str(other['site_id']),'email':email,'display_name':'Synthetic newer recipient','role':'reporter','reason':'Synthetic competing invitation'},status=201)
        sent_b=post(second_manager,'/access/invitations/'+b['id']+'/send',{'expected_version':1,'reason':'Synthetic second delivery'})
        second_preview=recipient.get('/api/v1/invitations/preview').json()['data']
        assert second_preview['role']=='reporter'
        assert recipient.post('/api/v1/invitations/accept',json={'invitation_reference':reference+'tampered'}).status_code==409
        acceptance={'invitation_reference':reference}
        assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==200
        assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==200
        post(second_manager,'/access/invitations/'+b['id']+'/revoke',{'expected_version':sent_b['version'],'reason':'Synthetic stale-preview test'})
        assert recipient.post('/api/v1/invitations/accept',json={'invitation_reference':second_preview['invitation_reference']}).status_code==409
        original_session=identity['session_id'];identity['session_id']=uuid.uuid4()
        recipient.headers['X-CSRF-Token']=supabase_auth.csrf_for(identity['session_id'],KEY)
        assert recipient.post('/api/v1/invitations/accept',json=acceptance).status_code==409
        identity['session_id']=original_session
        with admin() as c:
            account=c.execute('SELECT id,tenant_id FROM users WHERE auth_user_id=%s',(provider,)).fetchone()
            assert account['tenant_id']==TENANT
            assert c.execute('SELECT site_id,role FROM memberships WHERE user_id=%s',(account['id'],)).fetchone()=={'site_id':SITE,'role':'contractor'}
    finally:
        if not existing:
            with admin() as c:c.execute("DELETE FROM memberships WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['outsider']['id'],other['site_id']))


def test_concurrent_site_admins_cannot_exceed_tenant_invitation_quota(sandbox):
    from concurrent.futures import ThreadPoolExecutor
    site_b=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor B')
    admin_a=login('admin')
    with admin() as c:
        c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role,active) VALUES(%s,%s,%s,'tenant_admin',true) ON CONFLICT(user_id,site_id,role) DO UPDATE SET active=true",(TENANT,USER['reviewer2']['id'],site_b))
        existing=c.execute("SELECT count(*) AS n FROM invitations WHERE tenant_id=%s AND created_at>now()-interval '1 day'",(TENANT,)).fetchone()['n']
        seeded=[]
        for i in range(max(0,49-existing)):
            iid=uuid.uuid4();seeded.append(iid)
            c.execute("INSERT INTO invitations(id,tenant_id,site_id,email,display_name,role,status,created_by,expires_at,reason) VALUES(%s,%s,%s,%s,'Seeded','reporter','revoked',%s,now()+interval '1 day','Quota seed')",(iid,TENANT,SITE,f'quota-seed-{iid.hex}@example.invalid',USER['admin']['id']))
    admin_b=login('reviewer2')
    try:
        def create_one(client,target_site,tag):
            return client.post('/api/v1/access/invitations',json={'site_id':str(target_site),'email':f'quota-{tag}-{uuid.uuid4().hex}@example.invalid','display_name':'Concurrent invite','role':'reporter','reason':'Quota race test'},headers={'Idempotency-Key':str(uuid.uuid4())}).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses=list(pool.map(lambda args:create_one(*args),[(admin_a,SITE,'a'),(admin_b,site_b,'b')]))
        assert sorted(statuses)==[201,429]
    finally:
        with admin() as c:
            c.execute("DELETE FROM memberships WHERE user_id=%s AND site_id=%s AND role='tenant_admin'",(USER['reviewer2']['id'],site_b))
            if seeded:c.execute('DELETE FROM invitations WHERE id=ANY(%s)',(seeded,))


def test_invitation_resend_attempts_are_bounded_per_day(sandbox,monkeypatch):
    manager=login('admin');email='resend-cap-'+uuid.uuid4().hex+'@example.invalid'
    monkeypatch.setattr(invitations,'provider_invite',lambda recipient:(str(uuid.uuid4()),'sent',None))
    created=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Resend Cap','role':'reporter','reason':'Test daily send cap'},status=201)
    with admin() as c:
        for i in range(10):
            c.execute("INSERT INTO invitation_events(id,tenant_id,invitation_id,actor_id,action,version,reason) VALUES(%s,%s,%s,%s,'invitation_send_requested',%s,'Seed send')",(uuid.uuid4(),TENANT,created['id'],USER['admin']['id'],i+1))
    capped=manager.post('/api/v1/access/invitations/'+created['id']+'/send',json={'expected_version':created['version'],'reason':'Over daily cap'},headers={'Idempotency-Key':str(uuid.uuid4())})
    assert capped.status_code==429
