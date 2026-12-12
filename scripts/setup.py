"""Reviewed LOCAL migrations, least-privilege roles/RLS and (only with --seed-demo) an isolated synthetic demo seed.

Run explicitly, never at API startup. Refuses non-loopback databases (unless a private host such as the
Compose service name is named with --allow-host), AUTH_MODE other than local, and production deployments.
"""
import argparse,json,os,secrets,sys,tempfile,uuid
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
R=Path(__file__).resolve().parents[1]
LOOPBACK={'127.0.0.1','localhost','::1'}
def uid(s):return str(uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/'+s))
password_file=R/'.runtime/demo-accounts.json'

def refuse_unsafe_target(dsn,environ,allowed_hosts=()):
    """Raise ValueError unless this is an explicitly local, non-hosted target."""
    if environ.get('AUTH_MODE','local')!='local':raise ValueError('setup.py is for local AUTH_MODE only; hosted Supabase uses reviewed migrations.')
    if environ.get('SHIELD_DEPLOYMENT_ENV')=='production':raise ValueError('setup.py never runs against production.')
    endpoint=urlsplit(dsn)
    if endpoint.scheme not in ('postgres','postgresql'):raise ValueError('ADMIN_DATABASE_URL must be a postgresql:// URL.')
    # libpq accepts comma-separated host lists; urlsplit().hostname only checks the first one.
    # Commas inside the userinfo (password) are legitimate, so inspect only the host[:port] part.
    if ',' in endpoint.netloc.rpartition('@')[2]:raise ValueError('Multiple database hosts are not accepted in ADMIN_DATABASE_URL.')
    # Query/libpq overrides could redirect an otherwise loopback-looking URL.
    if {'host','hostaddr','service'}&{key.lower() for key in parse_qs(endpoint.query)}:raise ValueError('Host overrides in ADMIN_DATABASE_URL are not accepted.')
    # libpq also honours inherited routing settings that override the URL host.
    inherited=[name for name in ('PGHOSTADDR','PGSERVICE','PGSERVICEFILE') if environ.get(name)]
    if inherited:raise ValueError('Unset '+', '.join(inherited)+' before running setup.py; they can redirect the connection away from the checked host.')
    if endpoint.hostname not in LOOPBACK|set(allowed_hosts):raise ValueError('Refusing a non-loopback database host. Use a local database, or name a private Compose host with --allow-host.')

def role_password(connection,role,password):
    """SCRAM-SHA-256 verifier computed client-side by libpq, so cleartext never appears in SQL text or server logs."""
    verifier=connection.pgconn.encrypt_password(password.encode(),role.encode(),b'scram-sha-256').decode()
    return sql.SQL('ALTER ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(role),sql.Literal(verifier))

def role_passwords(environ):
    app=environ['APP_DB_PASSWORD']
    worker=environ.get('WORKER_DB_PASSWORD')
    if not worker:
        # The worker connects with WORKER_DATABASE_URL, so a password set only there must win over the shared one.
        # Parse as libpq does, so a ?password= parameter keeps its precedence over the authority part.
        try:params=conninfo_to_dict(environ.get('WORKER_DATABASE_URL',''))
        except psycopg.ProgrammingError:params={}
        worker=params.get('password') if params.get('user')=='shield_worker' and params.get('password') else app
        if worker==app:
            # Legacy .runtime/env files predate a separate worker credential; rerun init_env.py to split them.
            print('WORKER_DB_PASSWORD is not set; shield_worker keeps the shared legacy password. Run scripts/init_env.py to generate a distinct one.',file=sys.stderr)
    return {'shield_app':app,'shield_worker':worker}

def parse_args(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed-demo',action='store_true',help='Create the ten synthetic *@shield.demo accounts and write .runtime/demo-accounts.json.')
    parser.add_argument('--allow-host',action='append',default=[],help='Additional private database hostname to accept (for example the Compose service "postgres").')
    return parser.parse_args(argv)

def main(argv=None):
    args=parse_args(argv)
    refuse_unsafe_target(os.environ['ADMIN_DATABASE_URL'],os.environ,args.allow_host)
    passwords=role_passwords(os.environ)
    accounts=configure(os.environ['ADMIN_DATABASE_URL'],passwords,args.seed_demo)
    if args.seed_demo:print('Migrations, least-privilege roles/RLS and ten isolated role/scope test accounts ready. Credentials: .runtime/demo-accounts.json')
    else:print('Migrations and least-privilege roles/RLS ready. No demo accounts were seeded (use --seed-demo for local synthetic accounts).')
    return accounts

def configure(admin_dsn,passwords,seed_demo):
    with psycopg.connect(admin_dsn) as c:
        c.execute("SELECT pg_advisory_xact_lock(730194)")
        c.execute('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,installed_at timestamptz NOT NULL DEFAULT now())')
        for migration in sorted((R/'migrations').glob('*.sql')):
            version=migration.name.split('_',1)[0]
            if not c.execute('SELECT 1 FROM schema_migrations WHERE version=%s',(version,)).fetchone():
                c.execute(migration.read_text(encoding='utf-8'))
                c.execute('INSERT INTO schema_migrations(version) VALUES(%s)',(version,))
        c.execute('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC')
        for role in ['shield_app','shield_worker']:
            if not c.execute('SELECT 1 FROM pg_roles WHERE rolname=%s',(role,)).fetchone():
                c.execute(sql.SQL('CREATE ROLE {} LOGIN').format(sql.Identifier(role)))
            # The env file is authoritative; this also applies a newly split worker password to existing roles.
            c.execute(role_password(c,role,passwords[role]))
            c.execute(sql.SQL('GRANT USAGE ON SCHEMA public TO {}').format(sql.Identifier(role)))
            c.execute(sql.SQL('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {}').format(sql.Identifier(role)))
            c.execute(sql.SQL('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {}').format(sql.Identifier(role)))
            if role=='shield_worker':
                c.execute('GRANT SELECT,UPDATE ON sensor_events TO shield_worker')
                c.execute('GRANT SELECT ON sensor_devices TO shield_worker')
                c.execute('GRANT SELECT,DELETE ON private_exports TO shield_worker')
                c.execute('GRANT SELECT, UPDATE ON media_assets,jobs TO shield_worker')
                c.execute('GRANT SELECT ON tasks,cases,tenants TO shield_worker')
            else:
                c.execute('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO shield_app')
                c.execute('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO shield_app')
                c.execute('GRANT SELECT,INSERT ON site_config_owner_changes,site_config_decisions TO shield_app')
                c.execute('GRANT INSERT,UPDATE ON site_config_owners TO shield_app')
                c.execute('GRANT SELECT,INSERT ON location_corrections TO shield_app')
                c.execute('GRANT SELECT ON effective_report_locations TO shield_app')
                c.execute('GRANT DELETE ON private_exports TO shield_app')
                c.execute('GRANT SELECT,UPDATE ON worker_trigger_state TO shield_app')
                c.execute('GRANT SELECT ON users,memberships,tenants,sites,sync_heads TO shield_app')
                c.execute('GRANT UPDATE (boundary,buffer_m,boundary_source,boundary_updated_at) ON sites TO shield_app')
                c.execute('GRANT INSERT,UPDATE ON memberships TO shield_app')
                c.execute('GRANT INSERT ON users TO shield_app')
                c.execute('GRANT SELECT,INSERT,UPDATE ON invitations TO shield_app')
                c.execute('GRANT SELECT ON site_config_owners TO shield_app')
                c.execute('GRANT SELECT,INSERT ON invitation_events,site_config_versions,site_config_publications TO shield_app')
                c.execute('GRANT SELECT,INSERT ON membership_changes,site_export_grants,private_exports,case_links,priority_reviews TO shield_app')
                c.execute('GRANT SELECT,DELETE ON sensitive_places TO shield_app')
                c.execute('GRANT INSERT (id,tenant_id,site_id,name,kind,location,source,actor_id,created_at) ON sensitive_places TO shield_app')
                c.execute('GRANT UPDATE (verified,verified_at,verified_by) ON sensitive_places TO shield_app')
                c.execute('GRANT SELECT,INSERT ON geofence_proposals TO shield_app')
                c.execute('GRANT UPDATE (status,decided_by,decided_at,decision_reason) ON geofence_proposals TO shield_app')
                c.execute('GRANT SELECT,INSERT ON information_requests TO shield_app')
                c.execute('GRANT UPDATE (status,reply,replied_by,replied_at,closed_at) ON information_requests TO shield_app')
                c.execute('GRANT SELECT,INSERT,UPDATE ON sessions,login_attempts,devices,cases,tasks,media_assets,jobs TO shield_app')
                c.execute('GRANT SELECT,INSERT,UPDATE ON telemetry_roads,telemetry_incidents TO shield_app')
                c.execute('GRANT SELECT,INSERT,UPDATE ON sensor_devices,sensor_events TO shield_app')
                c.execute('GRANT SELECT,INSERT ON sensor_readings,sensor_maintenance_results TO shield_app')
                c.execute('GRANT SELECT,INSERT,UPDATE ON hardware_partners TO shield_app')
                c.execute('GRANT SELECT,INSERT ON reports,results,evidence_links,case_events,audit_events,sync_operations,change_log TO shield_app')
        tables=['sites','devices','reports','cases','tasks','results','media_assets','evidence_links','case_events','audit_events','sync_operations','jobs','change_log']
        for table in tables:
            c.execute(sql.SQL('ALTER TABLE {} ENABLE ROW LEVEL SECURITY').format(sql.Identifier(table)))
            c.execute(sql.SQL('ALTER TABLE {} FORCE ROW LEVEL SECURITY').format(sql.Identifier(table)))
            c.execute(sql.SQL('DROP POLICY IF EXISTS scoped ON {}').format(sql.Identifier(table)))
            c.execute(sql.SQL("CREATE POLICY scoped ON {} TO shield_app,shield_worker USING (tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK (tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid)").format(sql.Identifier(table)))
        for table in ['tenants','sessions','login_attempts','schema_migrations']:
            c.execute(sql.SQL('ALTER TABLE {} ENABLE ROW LEVEL SECURITY').format(sql.Identifier(table)))
            c.execute(sql.SQL('ALTER TABLE {} FORCE ROW LEVEL SECURITY').format(sql.Identifier(table)))
        c.execute('DROP POLICY IF EXISTS server_tenant_read ON tenants')
        c.execute('CREATE POLICY server_tenant_read ON tenants FOR SELECT TO shield_app,shield_worker USING (true)')
        c.execute('DROP POLICY IF EXISTS local_session_access ON sessions')
        c.execute('CREATE POLICY local_session_access ON sessions FOR ALL TO shield_app USING (true) WITH CHECK (true)')
        c.execute('DROP POLICY IF EXISTS local_login_attempt_access ON login_attempts')
        c.execute('CREATE POLICY local_login_attempt_access ON login_attempts FOR ALL TO shield_app USING (true) WITH CHECK (true)')
        if not seed_demo:return None
        from argon2 import PasswordHasher
        ph=PasswordHasher()
        password=json.loads(password_file.read_text(encoding='utf-8'))['password'] if password_file.exists() else secrets.token_urlsafe(16)
        # FK integrity is enforced even for a superuser creating the isolated fixtures.
        for tenant in ['sammarth','other']:
            c.execute('INSERT INTO tenants VALUES(%s,%s) ON CONFLICT DO NOTHING',(uid(tenant),tenant+' · synthetic demo'))
        for site,tenant in [('Demo corridor A','sammarth'),('Demo corridor B','sammarth'),('Other organization','other')]:
            c.execute('INSERT INTO sites(id,tenant_id,name) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(uid(site),uid(tenant),site+' (fictional)'))
        accounts=[]
        for name,role,site,tenant in [('reporter','reporter','Demo corridor A','sammarth'),('reporter2','reporter','Demo corridor A','sammarth'),('inspector','inspector','Demo corridor A','sammarth'),('contractor','contractor','Demo corridor A','sammarth'),('reviewer','reviewer','Demo corridor A','sammarth'),('reviewer2','reviewer','Demo corridor A','sammarth'),('wrongsite','inspector','Demo corridor B','sammarth'),('admin','tenant_admin','Demo corridor A','sammarth'),('unconfigured',None,'Demo corridor A','sammarth'),('outsider','reviewer','Other organization','other')]:
            c.execute('INSERT INTO users(id,tenant_id,identifier,display_name,password_hash) VALUES(%s,%s,%s,%s,%s) ON CONFLICT(identifier) DO NOTHING',(uid(name),uid(tenant),name+'@shield.demo',name.title()+' · demo',ph.hash(password)))
            if role:c.execute('INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,%s) ON CONFLICT DO NOTHING',(uid(tenant),uid(name),uid(site),role))
            accounts.append({'identifier':name+'@shield.demo','role':role,'site':site,'id':uid(name)})
    runtime_dir=R.joinpath('.runtime')
    runtime_dir.mkdir(mode=0o700,exist_ok=True)
    runtime_dir.chmod(0o700)
    payload=json.dumps({'notice':'Local synthetic demo credentials only; do not deploy these accounts publicly.','password':password,'accounts':accounts},indent=2)
    fd,tmp_name=tempfile.mkstemp(prefix='.demo-accounts-',dir=runtime_dir)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as stream:
            stream.write(payload)
        os.chmod(tmp_name,0o600)
        os.replace(tmp_name,password_file)
    except BaseException:
        if os.path.exists(tmp_name):os.unlink(tmp_name)
        raise
    return accounts

if __name__=='__main__':
    try:main()
    except KeyError as error:raise SystemExit(f'Local setup refused: set {error.args[0]} (load .runtime/env).') from None
    except ValueError as error:raise SystemExit(f'Local setup refused: {error}') from None
