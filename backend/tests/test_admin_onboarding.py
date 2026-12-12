import uuid
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app import invitations, supabase_auth
from backend.app.security import KEY
from test_admin_p1 import sandbox
from test_m0 import SITE, TENANT, admin, login, post


@pytest.fixture(autouse=True)
def retire_created_accounts():
    yield
    with admin() as c:
        c.execute("UPDATE users SET active=false WHERE identifier LIKE 'created-%@example.invalid' OR identifier LIKE 'personal-%@example.invalid'")


def test_admin_creates_each_existing_role_without_public_escalation(sandbox):
    manager=login('admin')
    for role in ('reporter','inspector','contractor','reviewer','tenant_admin'):
        email='created-'+uuid.uuid4().hex+'@example.invalid'
        body={'site_id':str(SITE),'email':email,'display_name':'Created '+role,'password':'Synthetic-test-password-2026!','role':role,'reason':'Administrator onboarding test'}
        key=str(uuid.uuid4())
        created=post(manager,'/access/users',body,key,status=201)
        assert post(manager,'/access/users',body,key,status=201)==created
        recipient=TestClient(app)
        response=recipient.post('/api/v1/session/login',json={'identifier':email,'password':body['password']},headers={'Origin':'http://testserver'})
        assert response.status_code==200,response.text
        session=recipient.get('/api/v1/session').json()['data']
        assert [m['role'] for m in session['memberships']]==[role]
        assert 'password' not in str(created)
        assert login('reporter').post('/api/v1/access/users',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
        assert manager.post('/api/v1/access/users',json=body,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==409
    wrong={**body,'email':'wrong-'+uuid.uuid4().hex+'@example.invalid','site_id':str(uuid.uuid4())}
    assert manager.post('/api/v1/access/users',json=wrong,headers={'Idempotency-Key':str(uuid.uuid4())}).status_code==403
    public=TestClient(app)
    assert public.post('/api/v1/session/signup',json={'identifier':wrong['email'],'display_name':'No escalation','password':body['password'],'role':'tenant_admin'},headers={'Origin':'http://testserver'}).status_code==422


def test_existing_personal_account_can_explicitly_accept_team_role(sandbox,monkeypatch):
    email='personal-'+uuid.uuid4().hex+'@example.invalid';subject=uuid.uuid4()
    visitor=TestClient(app);r=visitor.post('/api/v1/session/signup',json={'identifier':email,'display_name':'Personal recipient','password':'Personal-password-2026!'},headers={'Origin':'http://testserver'})
    assert r.status_code==201,r.text
    with admin() as c:
        old=c.execute('UPDATE users SET auth_user_id=%s WHERE identifier=%s RETURNING id,tenant_id',(subject,email)).fetchone()
    manager=login('admin')
    monkeypatch.setattr(invitations,'provider_invite',lambda recipient:(None,'failed','Existing identity signs in to accept'))
    created=post(manager,'/access/invitations',{'site_id':str(SITE),'email':email,'display_name':'Personal recipient','role':'inspector','reason':'Join existing account'},status=201)
    post(manager,'/access/invitations/'+created['id']+'/send',{'expected_version':1,'reason':'Notify recipient'})
    identity={'email':email,'user_id':subject,'session_id':uuid.uuid4()}
    monkeypatch.setattr(invitations,'invitee',lambda request:identity)
    client=TestClient(app);client.headers.update({'Origin':'http://testserver','X-CSRF-Token':supabase_auth.csrf_for(identity['session_id'],KEY)})
    preview=client.get('/api/v1/invitations/preview').json()['data']
    accepted=client.post('/api/v1/invitations/accept',json={'invitation_reference':preview['invitation_reference']})
    assert accepted.status_code==200,accepted.text
    assert client.post('/api/v1/invitations/accept',json={'invitation_reference':preview['invitation_reference']}).status_code==200
    with admin() as c:
        current=c.execute('SELECT id,tenant_id FROM users WHERE auth_user_id=%s',(subject,)).fetchone()
        assert current['id']==old['id'] and current['tenant_id']==TENANT and old['tenant_id']!=TENANT
        assert c.execute('SELECT role FROM memberships WHERE user_id=%s',(old['id'],)).fetchone()['role']=='inspector'
