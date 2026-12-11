"""Local ops script guards (#42): setup.py target/seed guards, SCRAM role passwords, worker credential split,
proxy-aware login rate-limit keying and npm isolation in run-local.sh. Uses disposable databases/roles only."""
import os,stat,subprocess,sys,uuid
from pathlib import Path
import psycopg,pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from starlette.requests import Request
from scripts import init_env,setup
from backend.app.main import client_address,parse_trusted_proxies

ROOT=Path(__file__).resolve().parents[2]
ADMIN=os.environ['ADMIN_DATABASE_URL']

@pytest.mark.parametrize('dsn,environ',[
    ('postgresql://postgres:x@db.abcdefghijklmnop.supabase.co:5432/postgres',{}),
    ('postgresql://u:p@10.0.0.5:5432/shield',{}),
    ('postgresql://u:p@postgres:5432/shield',{}),
    ('postgresql://u:p@127.0.0.1:5432/shield?host=db.example.com',{}),
    ('postgresql:///shield',{}),
    ('mysql://u:p@127.0.0.1/shield',{}),
    ('postgresql://u:p@127.0.0.1:5432/shield',{'AUTH_MODE':'supabase'}),
    ('postgresql://u:p@127.0.0.1:5432/shield',{'SHIELD_DEPLOYMENT_ENV':'production'}),
    ('postgresql://u:p@127.0.0.1:5432/shield',{'PGHOSTADDR':'203.0.113.5'}),
    ('postgresql://u:p@127.0.0.1:5432/shield',{'PGSERVICE':'hosted'}),
    ('postgresql://u:p@127.0.0.1:5432/shield',{'PGSERVICEFILE':'/tmp/pg_service.conf'}),
])
def test_setup_refuses_hosted_remote_and_non_local_targets(dsn,environ):
    with pytest.raises(ValueError):setup.refuse_unsafe_target(dsn,environ)

def test_setup_accepts_loopback_and_explicitly_named_private_host():
    for host in ('127.0.0.1','localhost','[::1]'):
        setup.refuse_unsafe_target(f'postgresql://u:p@{host}:5432/shield',{'AUTH_MODE':'local'})
    setup.refuse_unsafe_target('postgresql://u:p@postgres:5432/shield',{},allowed_hosts=['postgres'])

def test_setup_cli_refuses_hosted_dsn_before_connecting(tmp_path):
    environment={**os.environ,'ADMIN_DATABASE_URL':'postgresql://postgres:secret@db.abcdefghijklmnop.supabase.co:5432/postgres'}
    result=subprocess.run([sys.executable,'scripts/setup.py','--seed-demo'],cwd=ROOT,env=environment,capture_output=True,text=True,timeout=60)
    assert result.returncode!=0 and 'Local setup refused' in result.stderr and 'secret' not in result.stderr+result.stdout

def test_role_password_sends_scram_verifier_that_authenticates():
    role='shield_scram_test_'+uuid.uuid4().hex[:10];password=uuid.uuid4().hex
    with psycopg.connect(ADMIN,autocommit=True) as connection:
        statement=setup.role_password(connection,role,password)
        text=statement.as_string(connection)
        assert password not in text and "PASSWORD 'SCRAM-SHA-256$" in text
        connection.execute(sql.SQL('CREATE ROLE {} NOLOGIN').format(sql.Identifier(role)))
        try:
            connection.execute(statement)
            stored=connection.execute('SELECT rolpassword FROM pg_authid WHERE rolname=%s',(role,)).fetchone()[0]
            assert stored.startswith('SCRAM-SHA-256$') and password not in stored
            target=conninfo_to_dict(ADMIN)
            with psycopg.connect(**{**target,'user':role,'password':password}) as login:
                assert login.execute('SELECT current_user').fetchone()[0]==role
        finally:
            connection.execute(sql.SQL('DROP ROLE IF EXISTS {}').format(sql.Identifier(role)))

def test_setup_without_seed_flag_migrates_but_creates_no_demo_accounts():
    name='shield_setup_test_'+uuid.uuid4().hex[:12]
    target=ADMIN.rsplit('/',1)[0]+'/'+name
    before=setup.password_file.stat().st_mtime_ns if setup.password_file.exists() else None
    with psycopg.connect(ADMIN,autocommit=True) as connection:
        connection.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        # Cluster roles are shared with the running suite: apply the same passwords it already uses.
        assert setup.configure(target,setup.role_passwords(os.environ),seed_demo=False) is None
        with psycopg.connect(target) as connection:
            assert connection.execute('SELECT count(*) FROM users').fetchone()[0]==0
            assert connection.execute('SELECT count(*) FROM tenants').fetchone()[0]==0
            assert connection.execute('SELECT count(*) FROM schema_migrations').fetchone()[0]>0
            for role in ('shield_app','shield_worker'):
                assert connection.execute('SELECT rolpassword FROM pg_authid WHERE rolname=%s',(role,)).fetchone()[0].startswith('SCRAM-SHA-256$')
        assert (setup.password_file.stat().st_mtime_ns if setup.password_file.exists() else None)==before
    finally:
        with psycopg.connect(ADMIN,autocommit=True) as connection:
            connection.execute(sql.SQL('DROP DATABASE IF EXISTS {} WITH (FORCE)').format(sql.Identifier(name)))

def test_setup_worker_password_is_distinct_when_configured_and_legacy_falls_back():
    assert setup.role_passwords({'APP_DB_PASSWORD':'a','WORKER_DB_PASSWORD':'w'})=={'shield_app':'a','shield_worker':'w'}
    assert setup.role_passwords({'APP_DB_PASSWORD':'a'})=={'shield_app':'a','shield_worker':'a'}
    # A customised env file may carry the worker password only in the URL the worker actually uses.
    assert setup.role_passwords({'APP_DB_PASSWORD':'a','WORKER_DATABASE_URL':'postgresql://shield_worker:w%40x@127.0.0.1:55439/shield'})=={'shield_app':'a','shield_worker':'w@x'}
    assert setup.role_passwords({'APP_DB_PASSWORD':'a','WORKER_DATABASE_URL':'postgresql://other:w@127.0.0.1/shield'})['shield_worker']=='a'
    assert setup.role_passwords({'APP_DB_PASSWORD':'a','WORKER_DATABASE_URL':'postgresql://shield_worker:w@127.0.0.1/shield?password=q'})['shield_worker']=='q'

def values(path):
    return dict(line.split('=',1) for line in path.read_text().splitlines() if line)

def test_init_env_generates_distinct_worker_credential_and_upgrades_legacy_files(tmp_path):
    fresh=tmp_path/'fresh/env'
    assert init_env.ensure(fresh)=='created' and stat.S_IMODE(fresh.stat().st_mode)==0o600
    env=values(fresh)
    assert len({env['SHIELD_DB_PASSWORD'],env['APP_DB_PASSWORD'],env['WORKER_DB_PASSWORD']})==3
    assert env['WORKER_DATABASE_URL']==f"postgresql://shield_worker:{env['WORKER_DB_PASSWORD']}@127.0.0.1:55439/shield"
    assert env['DATABASE_URL'].startswith(f"postgresql://shield_app:{env['APP_DB_PASSWORD']}@")
    assert init_env.ensure(fresh)=='unchanged' and values(fresh)==env
    legacy=tmp_path/'legacy/env';legacy.parent.mkdir()
    legacy.write_text('APP_DB_PASSWORD=shared\nWORKER_DATABASE_URL=postgresql://shield_worker:shared@127.0.0.1:55439/shield\nMEDIA_SIGNING_KEY=k\n')
    assert init_env.ensure(legacy)=='upgraded' and stat.S_IMODE(legacy.stat().st_mode)==0o600
    env=values(legacy)
    assert env['APP_DB_PASSWORD']=='shared' and env['MEDIA_SIGNING_KEY']=='k' and env['WORKER_DB_PASSWORD'] not in ('','shared')
    assert env['WORKER_DATABASE_URL']==f"postgresql://shield_worker:{env['WORKER_DB_PASSWORD']}@127.0.0.1:55439/shield"

def request(peer,forwarded=()):
    return Request({'type':'http','method':'POST','path':'/api/v1/session/login','client':(peer,1234),
                    'headers':[(b'x-forwarded-for',value.encode()) for value in forwarded]})

def test_login_rate_limit_address_ignores_forwarded_headers_unless_peer_is_trusted_proxy():
    proxies=parse_trusted_proxies('10.0.0.0/8, 127.0.0.1')
    # Default (no trusted proxies): spoofed headers never change the key.
    assert client_address(request('203.0.113.9',['198.51.100.1']),())=='203.0.113.9'
    assert client_address(request('10.0.0.2',['198.51.100.1']),())=='10.0.0.2'
    # Untrusted peer with a configured proxy list is still taken literally.
    assert client_address(request('203.0.113.9',['198.51.100.1']),proxies)=='203.0.113.9'
    # Trusted proxy: rightmost untrusted hop wins; client-prepended spoofed entries are ignored.
    assert client_address(request('10.0.0.2',['6.6.6.6, 198.51.100.7, 10.1.2.3']),proxies)=='198.51.100.7'
    assert client_address(request('127.0.0.1',['1.1.1.1','198.51.100.8']),proxies)=='198.51.100.8'
    # Nothing attributable: keep the (shared) proxy address rather than an arbitrary header value.
    assert client_address(request('10.0.0.2',[]),proxies)=='10.0.0.2'
    assert client_address(request('10.0.0.2',['not-an-ip']),proxies)=='10.0.0.2'
    assert client_address(request('10.0.0.2',['10.9.9.9']),proxies)=='10.0.0.2'

def test_run_local_builds_frontend_without_private_settings():
    script=(ROOT/'scripts/run-local.sh').read_text()
    source=script.index('source .runtime/env')
    npm_calls=[line for line in script.splitlines() if 'npm' in line and '--prefix frontend' in line]
    assert npm_calls and all(line.startswith('npm_without_secrets ') for line in npm_calls)
    assert all(script.index(line)<source for line in npm_calls)
    assert 'scripts/setup.py --seed-demo' in script

def test_run_local_strips_final_env_assignment_without_trailing_newline(tmp_path):
    script=(ROOT/'scripts/run-local.sh').read_text()
    start=script.index('npm_without_secrets() {');end=script.index('\n}\n',start)+3
    (tmp_path/'.runtime').mkdir();(tmp_path/'.runtime/env').write_text('APP_DB_PASSWORD=a\nMEDIA_SIGNING_KEY=k')
    bin_dir=tmp_path/'bin';bin_dir.mkdir();fake=bin_dir/'npm';fake.write_text('#!/bin/sh\nenv\n');fake.chmod(0o755)
    result=subprocess.run(['bash','-c',script[start:end]+'npm_without_secrets run build'],cwd=tmp_path,capture_output=True,text=True,
                          env={'PATH':f"{bin_dir}:{os.environ['PATH']}",'APP_DB_PASSWORD':'leak','MEDIA_SIGNING_KEY':'leak','KEEP':'1'},timeout=30)
    assert result.returncode==0 and 'KEEP=1' in result.stdout and 'leak' not in result.stdout

def test_every_uvicorn_launch_leaves_proxy_trust_to_the_application():
    # Uvicorn otherwise rewrites request.client from X-Forwarded-For for loopback peers before client_address() runs.
    launches={'infra/Dockerfile':'"--no-proxy-headers"','scripts/check_access.py':"'--no-proxy-headers'",'scripts/run-local.sh':'--no-proxy-headers'}
    for path,flag in launches.items():
        text=(ROOT/path).read_text()
        assert 'uvicorn' in text and flag in text,path
    assert 'SHIELD_TRUSTED_PROXIES: ${SHIELD_TRUSTED_PROXIES:-}' in (ROOT/'infra/compose.yaml').read_text()

def test_compose_uses_separate_worker_credential_and_explicit_setup_flags():
    compose=(ROOT/'infra/compose.yaml').read_text()
    assert 'command: [python, scripts/setup.py, --seed-demo, --allow-host, postgres]' in compose
    assert 'postgresql://shield_worker:${WORKER_DB_PASSWORD' in compose
    assert 'shield_worker:${APP_DB_PASSWORD}' not in compose
