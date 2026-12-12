import uuid
from datetime import datetime,timezone,timedelta
from unittest.mock import Mock
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app import supabase_auth
from test_m0 import admin,USER,SITE,isolated_test_rate_limit
from test_admin_p1 import sandbox

@pytest.fixture
def google(sandbox,monkeypatch):
    subject=uuid.uuid4()
    identity=dict(user_id=subject,session_id=uuid.uuid4(),email='owner@example.test',google_verified=True,
                  expires=int((datetime.now(timezone.utc)+timedelta(minutes=20)).timestamp()),mfa_enrolled=False,aal='aal1')
    monkeypatch.setattr(supabase_auth,'LOCAL_GOOGLE_ENABLED',True)
    monkeypatch.setenv('SHIELD_LOCAL_GOOGLE_EMAIL','owner@example.test')
    monkeypatch.setenv('SHIELD_LOCAL_GOOGLE_ACTOR','reviewer@shield.demo')
    monkeypatch.setattr(supabase_auth,'verified_identity',lambda token: identity if token=='verified-google-token' else (_ for _ in ()).throw(HTTPException(401,'Invalid token')))
    with admin() as c:
        previous=c.execute('SELECT auth_user_id FROM users WHERE id=%s',(USER['reviewer']['id'],)).fetchone()['auth_user_id']
        c.execute('UPDATE users SET auth_user_id=NULL WHERE id=%s',(USER['reviewer']['id'],))
    yield identity
    with admin() as c:c.execute('UPDATE users SET auth_user_id=%s WHERE id=%s',(previous,USER['reviewer']['id']))

def exchange(client,token='verified-google-token',origin='http://testserver'):
    return client.post('/api/v1/session/google',headers={'Origin':origin,'Authorization':'Bearer '+token})


def test_google_opens_same_local_actor_with_cookie_csrf_and_logout(google,monkeypatch):
    client=TestClient(app)
    response=exchange(client);assert response.status_code==200,response.text
    assert response.json()['data']['id']==USER['reviewer']['id']
    cookie=response.headers['set-cookie'];assert 'HttpOnly' in cookie and 'SameSite=strict' in cookie
    session=client.get('/api/v1/session');assert session.status_code==200,session.text
    assert session.json()['data']['memberships'][0]['role']=='reviewer'
    assert client.get('/api/v1/cases?site_id='+str(SITE)).status_code==200
    # Local sessions still enforce current membership state and CSRF.
    assert client.post('/api/v1/session/logout',headers={'Origin':'http://testserver'}).status_code==403
    csrf=session.json()['data']['csrf_token']
    assert client.post('/api/v1/session/logout',headers={'Origin':'http://testserver','X-CSRF-Token':csrf}).status_code==200
    assert client.get('/api/v1/session').status_code==401


def test_google_rejects_wrong_unverified_or_injected_identity(google):
    client=TestClient(app)
    assert exchange(client,token='forged').status_code==401
    assert exchange(client,origin='https://attacker.example').status_code==403
    google['email']='another@example.test';assert exchange(client).status_code==403
    google['email']='owner@example.test';google['google_verified']=False
    assert exchange(client).status_code==403
    assert not client.cookies.get('shield_session')


def test_google_cannot_rebind_actor_or_revive_revoked_role(google):
    with admin() as c:c.execute('UPDATE users SET auth_user_id=%s WHERE id=%s',(uuid.uuid4(),USER['reviewer']['id']))
    assert exchange(TestClient(app)).status_code==403
    with admin() as c:
        c.execute('UPDATE users SET auth_user_id=NULL WHERE id=%s',(USER['reviewer']['id'],))
        c.execute("UPDATE memberships SET active=false WHERE user_id=%s AND site_id=%s AND role='reviewer'",(USER['reviewer']['id'],SITE))
    try:assert exchange(TestClient(app)).status_code==403
    finally:
        with admin() as c:c.execute("UPDATE memberships SET active=true WHERE user_id=%s AND site_id=%s AND role='reviewer'",(USER['reviewer']['id'],SITE))


def test_google_feature_is_explicit_and_private(google,monkeypatch):
    monkeypatch.setattr(supabase_auth,'SUPABASE_URL','https://project.example')
    monkeypatch.setattr(supabase_auth,'PUBLISHABLE_KEY','sb_publishable_test')
    config=supabase_auth.public_config()
    assert config['mode']=='local' and config['local_google_enabled']
    assert 'owner@example.test' not in str(config)
    monkeypatch.setattr(supabase_auth,'LOCAL_GOOGLE_ENABLED',False)
    assert exchange(TestClient(app)).status_code==404


def test_google_preserves_existing_mfa_requirement(google):
    google['mfa_enrolled']=True;google['aal']='aal1'
    client=TestClient(app)
    assert exchange(client).status_code==403
    assert not client.cookies.get('shield_session')
    google['aal']='aal2'
    assert exchange(client).status_code==200
