"""Provider responses are mocked; PostgreSQL policy/auth-session checks use an isolated real DB.

Hosted Google consent, real Auth/Storage, and project advisors require the user's project login.
"""
import base64
from contextlib import contextmanager
import json,os,time,uuid
from pathlib import Path
import httpx,psycopg,pytest
from psycopg import sql
from fastapi import HTTPException
from fastapi.testclient import TestClient
from backend.app import main,security,supabase_auth
from backend.app.object_store import SupabaseObjects

ROOT=Path(__file__).resolve().parents[2]
URL='https://unit-project.supabase.co'

def token(user,session,**extra):
    claims={'sub':str(user),'session_id':str(session),'iss':URL+'/auth/v1','aud':'authenticated','exp':int(time.time())+3600,**extra}
    payload=base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip('=')
    return 'header.'+payload+'.fixture-signature'

@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(supabase_auth,'AUTH_MODE','supabase');monkeypatch.setattr(supabase_auth,'SUPABASE_URL',URL);monkeypatch.setattr(supabase_auth,'PUBLISHABLE_KEY','sb_publishable_fixture')

@pytest.fixture
def isolated_identity_db(monkeypatch,configured):
    name='shield_auth_test_'+uuid.uuid4().hex[:12]
    admin=os.environ['ADMIN_DATABASE_URL'];target=admin.rsplit('/',1)[0]+'/'+name
    roles={name+'_app',name+'_worker'}
    with psycopg.connect(admin,autocommit=True) as connection:
        connection.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        with psycopg.connect(target) as connection:
            # Minimal stand-ins for managed tables; never change the shared/local demo's auth schema.
            connection.execute("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,is_anonymous boolean DEFAULT false,banned_until timestamptz,deleted_at timestamptz); CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,not_after timestamptz); CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])")
            for role in ['anon','authenticated']:
                if not connection.execute('SELECT 1 FROM pg_roles WHERE rolname=%s',(role,)).fetchone():connection.execute(sql.SQL('CREATE ROLE {} NOLOGIN').format(sql.Identifier(role)))
            baseline=next((ROOT/'supabase/migrations').glob('*_shield_private_backend.sql')).read_text()
            baseline=baseline.replace('shield_app',name+'_app').replace('shield_worker',name+'_worker')
            connection.execute(baseline)
            tenant,site,actor,auth_id,session=[uuid.uuid4() for _ in range(5)]
            connection.execute("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(%s,'invited@example.test',now())",(auth_id,))
            connection.execute('INSERT INTO auth.sessions(id,user_id) VALUES(%s,%s)',(session,auth_id))
            connection.execute("INSERT INTO shield.tenants VALUES(%s,'Synthetic Auth test')",(tenant,))
            connection.execute("INSERT INTO shield.sites(id,tenant_id,name) VALUES(%s,%s,'Synthetic site')",(site,tenant))
            connection.execute("INSERT INTO shield.users(id,tenant_id,identifier,display_name,password_hash,auth_user_id) VALUES(%s,%s,'invited@example.test','Fixture actor','supabase-managed',%s)",(actor,tenant,auth_id))
            connection.execute("INSERT INTO shield.memberships VALUES(%s,%s,%s,'reporter',true)",(tenant,actor,site))
        @contextmanager
        def scoped(tenant_id=None):
            from psycopg.rows import dict_row
            with psycopg.connect(target,row_factory=dict_row) as connection:
                connection.execute(sql.SQL('SET ROLE {}').format(sql.Identifier(name+'_app')))
                connection.execute('SET LOCAL search_path=shield,extensions,public')
                connection.execute("SELECT set_config('app.tenant_id',%s,true)",(str(tenant_id) if tenant_id else '',))
                yield connection
        monkeypatch.setattr(security,'transaction',scoped);monkeypatch.setattr(main,'transaction',scoped)
        bearer=token(auth_id,session)
        def user_response(url,**kwargs):
            assert url==URL+'/auth/v1/user'
            if kwargs['headers']['Authorization']!='Bearer '+bearer:return httpx.Response(401,json={'message':'Invalid token'})
            return httpx.Response(200,json={'id':str(auth_id),'email_confirmed_at':'2026-12-04T00:00:00Z','user_metadata':{'role':'reviewer','tenant_id':str(uuid.uuid4())}})
        monkeypatch.setattr(supabase_auth.httpx,'get',user_response)
        yield {'url':target,'token':bearer,'user':actor,'auth':auth_id,'session':session,'site':site,'role':name+'_app'}
    finally:
        with psycopg.connect(admin,autocommit=True) as connection:
            connection.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
            for role in roles:connection.execute(sql.SQL('DROP ROLE IF EXISTS {}').format(sql.Identifier(role)))

def test_provider_auth_preserves_rbac_csrf_and_live_revocation(isolated_identity_db):
    f=isolated_identity_db
    with TestClient(main.app,raise_server_exceptions=False) as client:
        client.headers['Authorization']='Bearer '+f['token']
        session=client.get('/api/v1/session');assert session.status_code==200,session.text
        assert session.json()['data']['id']==str(f['user'])
        assert session.json()['data']['memberships'][0]['role']=='reporter'
        assert 'HttpOnly' in session.headers['set-cookie']
        assert client.get('/api/v1/cases',params={'site_id':str(f['site'])}).status_code==403
        report={'client_report_id':str(uuid.uuid4()),'site_id':str(f['site']),'observed_at':'2026-12-04T00:00:00Z','landmark_text':'Synthetic Supabase fixture'}
        assert client.post('/api/v1/reports',json=report).status_code==403
        client.headers.update({'Origin':'http://testserver','X-CSRF-Token':session.json()['data']['csrf_token'],'Idempotency-Key':str(uuid.uuid4())})
        result=client.post('/api/v1/reports',json=report);assert result.status_code==201,result.text
        client.headers.pop('Authorization')
        # Private browser image/link requests can use the HttpOnly provider cookie.
        assert client.get('/api/v1/reports/'+result.json()['data']['report_id']).status_code==200
        with psycopg.connect(f['url']) as connection:connection.execute('DELETE FROM auth.sessions WHERE id=%s',(f['session'],))
        assert client.get('/api/v1/session').status_code==401

def test_unassigned_identity_and_legacy_cookie_cannot_bypass_supabase(isolated_identity_db):
    f=isolated_identity_db
    with TestClient(main.app,raise_server_exceptions=False) as client:
        client.cookies.set('shield_session','some-old-local-cookie')
        assert client.get('/api/v1/session').status_code==401
        assert client.post('/api/v1/session/login',json={'identifier':'reporter@shield.demo','password':'fixture'}).status_code==404
        client.headers['Authorization']='Bearer '+f['token']
        with psycopg.connect(f['url']) as connection:connection.execute('UPDATE shield.users SET auth_user_id=NULL WHERE id=%s',(f['user'],))
        response=client.get('/api/v1/session');assert response.status_code==403
        assert 'Access not configured' in response.json()['detail']
        config=client.get('/api/v1/auth/config').json()['data'];assert 'secret_key' not in config and config['publishable_key'].startswith('sb_publishable_')

def test_private_schema_rls_and_auth_column_grants(isolated_identity_db):
    f=isolated_identity_db
    with psycopg.connect(f['url']) as connection:
        checks=connection.execute("SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class JOIN pg_namespace ON pg_namespace.oid=relnamespace WHERE nspname='shield' AND relkind='r'").fetchall()
        assert len(checks)==19 and all(row[1] and row[2] for row in checks)
        connection.execute(sql.SQL('SET ROLE {}').format(sql.Identifier(f['role'])))
        assert connection.execute('SELECT count(*) FROM shield.sites').fetchone()[0]==0
        connection.execute('SELECT id,user_id,not_after FROM auth.sessions')
        with pytest.raises(psycopg.errors.InsufficientPrivilege):connection.execute('SELECT email FROM auth.users')
    with psycopg.connect(f['url']) as connection:
        connection.execute('SET ROLE authenticated')
        with pytest.raises(psycopg.errors.InsufficientPrivilege):connection.execute('SELECT * FROM shield.users')

def test_auth_rejects_expired_unverified_or_wrong_issuer(configured,monkeypatch):
    uid,sid=uuid.uuid4(),uuid.uuid4()
    monkeypatch.setattr(supabase_auth.httpx,'get',lambda *a,**kw:httpx.Response(200,json={'id':str(uid),'email_confirmed_at':'2026-12-04T00:00:00Z'}))
    for value in [token(uid,sid,exp=0),token(uid,sid,iss='https://evil.example/auth/v1'),'invalid']:
        with pytest.raises(HTTPException) as exc:supabase_auth.verified_identity(value)
        assert exc.value.status_code==401
    monkeypatch.setattr(supabase_auth.httpx,'get',lambda *a,**kw:httpx.Response(401))
    with pytest.raises(HTTPException) as exc:supabase_auth.verified_identity(token(uid,sid))
    assert exc.value.status_code==401

@pytest.mark.parametrize('status,code,expected',[(200,None,True),(404,'NoSuchKey',False),(404,None,False),(404,'NoSuchBucket',None),(403,'InvalidJWT',None),(503,None,None)])
def test_storage_exists_distinguishes_missing_object_from_access_failure(status,code,expected):
    def handle(request):
        assert '/object/info/shield-evidence/fixture.jpg' in str(request.url)
        assert request.headers['apikey']=='sb_secret_fixture' and 'Authorization' not in request.headers
        return httpx.Response(status,json={'code':code} if code else {})
    store=SupabaseObjects(URL,'sb_secret_fixture',client=httpx.Client(transport=httpx.MockTransport(handle)))
    if expected is None:
        with pytest.raises(OSError):store.exists('fixture.jpg')
    else:assert store.exists('fixture.jpg') is expected

def test_storage_is_private_bounded_and_does_not_overwrite():
    objects={}
    def handle(request):
        key=request.url.path.split('/')[-1]
        if request.method=='POST':
            assert request.headers['x-upsert']=='false';objects[key]=request.content;return httpx.Response(200,json={})
        if request.method=='GET':return httpx.Response(200,content=objects[key])
        if request.method=='DELETE':return httpx.Response(200,json={})
        raise AssertionError('Unexpected storage operation')
    store=SupabaseObjects(URL,'sb_secret_fixture',client=httpx.Client(transport=httpx.MockTransport(handle)))
    store.write('fixture.jpg',b'fixture','image/jpeg');assert store.read('fixture.jpg')==b'fixture'
    for key in ['../private','/etc/passwd','a/b','..','a\\b']:
        with pytest.raises(ValueError):store.read(key)
    with pytest.raises(ValueError):store.write('big.jpg',b'x'*(5242880+1),'image/jpeg')
