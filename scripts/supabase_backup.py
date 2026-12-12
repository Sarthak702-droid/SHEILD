"""Encrypted application recovery snapshots; no Auth passwords, tokens or server keys.

Capture uses a read-only repeatable-read transaction and immutable Storage keys.
Verify restores only into a newly created disposable LOCAL database, never live data.
Managed Auth/provider configuration requires its separate project recovery procedure.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import stat
import subprocess
import tarfile
import tempfile
import time
from urllib.parse import urlsplit
import uuid

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
from backend.app.object_store import LocalObjects, SupabaseObjects
from scripts.supabase_transfer import TABLES

ROOT = Path(__file__).resolve().parents[1]
MAX_ARCHIVE_BYTES = 2 * 1024**3


def init_key(path):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as out:
        out.write(secrets.token_urlsafe(48))


def private_key(path):
    path = Path(path)
    if not path.exists():
        raise ValueError('Existing recovery key is required; use init-key explicitly.')
    if path.is_symlink() or not stat.S_ISREG(path.stat().st_mode) or path.stat().st_mode & 0o077:
        raise ValueError('Recovery key must be an owner-only regular file.')
    key = path.read_bytes()
    if not 32 <= len(key) <= 256 or b'\n' in key:
        raise ValueError('Invalid recovery key file.')
    return key


def sign_manifest(directory, fingerprint):
    import re
    if not re.fullmatch(r'[A-Fa-f0-9]{40}|[A-Fa-f0-9]{64}', fingerprint or ''):
        raise ValueError('An explicit full signing-key fingerprint is required.')
    signature = directory / 'manifest.sig'
    result = subprocess.run(['gpg', '--batch', '--no-options', '--local-user', fingerprint,
                             '--output', str(signature), '--detach-sign', str(directory / 'manifest.json')],
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=60)
    if result.returncode:
        raise ValueError('Manifest signing failed; no signed backup was produced.')
    signature.chmod(0o600)


def verify_manifest(manifest_bytes, signature_bytes, keyring, directory):
    keyring = Path(keyring)
    if keyring.is_symlink() or not keyring.is_file() or keyring.stat().st_mode & 0o022:
        raise ValueError('Trusted signing keyring must be a regular file not writable by others.')
    with tempfile.TemporaryDirectory(prefix='signature-', dir=directory) as scratch:
        work = Path(scratch)
        (work/'manifest.json').write_bytes(manifest_bytes)
        (work/'manifest.sig').write_bytes(signature_bytes)
        result = subprocess.run(['gpgv', '--homedir', str(work), '--keyring', str(keyring.resolve()),
                                 str(work/'manifest.sig'), str(work/'manifest.json')],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=30)
        if result.returncode:
            raise ValueError('Recovery manifest signature is not trusted or has been modified.')


def crypt(source, destination, key, decrypt=False):
    command = ['gpg', '--batch', '--yes', '--no-options', '--pinentry-mode', 'loopback',
               '--passphrase-fd', '0', '--output', str(destination)]
    command += ['--decrypt'] if decrypt else ['--symmetric', '--cipher-algo', 'AES256']
    command.append(str(source))
    with tempfile.TemporaryDirectory(prefix='gpg-', dir=destination.parent) as home:
        result = subprocess.run(command, input=key + b'\n', stdout=subprocess.DEVNULL,
                                stderr=subprocess.PIPE, env={'PATH':os.defpath, 'GNUPGHOME': home}, timeout=300)
    if result.returncode:
        destination.unlink(missing_ok=True)
        raise RuntimeError('Recovery archive encryption/authentication failed.')
    destination.chmod(0o600)


def schema_hashes():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted((ROOT / 'supabase/migrations').glob('*.sql'))
            if not p.name.endswith(('_worker_scheduler_extensions.sql','_harden_worker_scheduler.sql'))}


def capture(dsn, store, directory):
    directory.mkdir(mode=0o700)
    (directory / 'tables').mkdir(mode=0o700)
    objects = LocalObjects(directory / 'objects')
    counts, references, originals = {}, set(), {}
    with psycopg.connect(dsn) as connection:
        connection.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        connection.execute('SET LOCAL search_path=shield,extensions,public')
        tenants = [r[0] for r in connection.execute('SELECT id FROM shield.tenants ORDER BY id')]
        for table in TABLES:
            n = 0
            path = directory / 'tables' / (table + '.jsonl')
            with path.open('x', encoding='utf8') as out:
                path.chmod(0o600)
                for tenant in tenants:
                    connection.execute("SELECT set_config('app.tenant_id',%s,true)", (str(tenant),))
                    column = 'id' if table == 'tenants' else 'tenant_id'
                    query = sql.SQL('SELECT to_jsonb(t) FROM shield.{} t WHERE {}=%s').format(
                        sql.Identifier(table), sql.Identifier(column))
                    for (row,) in connection.execute(query, (tenant,)):
                        if table == 'users' and row['password_hash'] != 'supabase-managed':
                            raise ValueError('Application snapshot must not contain password credentials.')
                        out.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n')
                        n += 1
                        if table == 'media_assets' and row['state'] != 'expired':
                            if row['state'] == 'ready' and not all(row.get(k) for k in ('object_key','derivative_key','sha256')):
                                raise ValueError('Ready media lacks recoverable metadata.')
                            references.update(row[k] for k in ('object_key','derivative_key') if row.get(k))
                            if row.get('object_key') and row.get('sha256'):
                                old = originals.setdefault(row['object_key'], row['sha256'])
                                if old != row['sha256']:
                                    raise ValueError('Conflicting immutable source checksums.')
            counts[table] = n
        files = {}
        def download(key):
            objects.path(key)  # Reject unsafe names before requesting or writing bytes.
            for attempt in range(3):
                try:
                    data = store.read(key)
                    break
                except OSError:
                    if attempt == 2:raise
                    time.sleep(0.5 * (attempt + 1))
            checksum = hashlib.sha256(data).hexdigest()
            if key in originals and originals[key] != checksum:
                raise ValueError('Hosted original bytes do not match recorded checksum.')
            objects.write(key, data, 'image/jpeg')
            objects.path(key).chmod(0o600)
            return 'objects/' + key, checksum
        with ThreadPoolExecutor(max_workers=6) as executor:
            for name, checksum in executor.map(download, sorted(references)):
                files[name] = checksum
                connection.execute('SELECT 1')
    for table in TABLES:
        name = 'tables/' + table + '.jsonl'
        files[name] = hashlib.sha256((directory / name).read_bytes()).hexdigest()
    manifest = {'format': 1, 'created_at': datetime.now(timezone.utc).isoformat(),
                'schema_hashes': schema_hashes(), 'counts': counts, 'files': files,
                'managed_auth_secrets_included': False, 'contains_personal_data': True}
    (directory / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
    (directory / 'manifest.json').chmod(0o600)
    return manifest


def package(directory, destination, key, signing_key=None):
    if destination.exists():
        raise ValueError('Archive destination already exists.')
    sign_manifest(directory, signing_key)
    with tempfile.TemporaryDirectory(prefix='pack-', dir=destination.parent) as scratch:
        plain = Path(scratch) / 'snapshot.tar'
        with tarfile.open(plain, 'w') as archive:
            manifest = json.loads((directory / 'manifest.json').read_text())
            for name in ['manifest.json', 'manifest.sig', *sorted(manifest['files'])]:
                archive.add(directory / name, arcname=name, recursive=False)
        crypt(plain, destination, key)


def archive_tables(manifest):
    # Preserve recovery of existing archives using their exact migration prefix.
    has_access=any(name.endswith('_role_access.sql') for name in manifest.get('schema_hashes',{}))
    has_p1=any(name.endswith('_admin_p1.sql') for name in manifest.get('schema_hashes',{}))
    p1={'invitations','invitation_events','site_config_owners','site_config_versions','site_config_publications'}
    extra={'site_export_grants','private_exports','case_links','priority_reviews'}
    has_extra=any(name.endswith('_remaining_product.sql') for name in manifest.get('schema_hashes',{}))
    has_geo=any(name.endswith('_geofencing.sql') for name in manifest.get('schema_hashes',{}))
    has_governance=any(name.endswith('_configuration_governance.sql') for name in manifest.get('schema_hashes',{}))
    has_sync=any(name.endswith('_committed_report_sync.sql') for name in manifest.get('schema_hashes',{}))
    has_corrections=any(name.endswith('_audited_location_corrections.sql') for name in manifest.get('schema_hashes',{}))
    has_info=any(name.endswith('_information_requests.sql') for name in manifest.get('schema_hashes',{}))
    has_geo_governance=any(name.endswith('_geofence_governance.sql') for name in manifest.get('schema_hashes',{}))
    has_telemetry=any(name.endswith('_telemetry.sql') for name in manifest.get('schema_hashes',{}))
    has_sensors=any(name.endswith('_sensor_devices.sql') for name in manifest.get('schema_hashes',{}))
    has_maintenance=any(name.endswith('_sensor_maintenance_rbac.sql') for name in manifest.get('schema_hashes',{}))
    return [table for table in TABLES if (has_maintenance or table not in {'hardware_partners','sensor_maintenance_results'}) and (has_sensors or table not in {'sensor_devices','sensor_readings','sensor_events'}) and (has_telemetry or table not in {'telemetry_roads','telemetry_incidents'}) and (has_geo_governance or table!='geofence_proposals') and (has_corrections or table!='location_corrections') and (has_info or table!='information_requests') and (has_sync or table!='sync_heads') and (has_governance or table not in {'site_config_owner_changes','site_config_decisions'}) and (has_geo or table!='sensitive_places') and (has_extra or table not in extra) and (has_access or table!='membership_changes') and (has_p1 or table not in p1)]


def unpack(archive_path, directory, key, trusted_keyring=None, allow_unsigned=False):
    directory.mkdir(mode=0o700)
    plain = directory / 'encrypted-payload.tar'
    crypt(archive_path, plain, key, decrypt=True)
    if plain.stat().st_size > MAX_ARCHIVE_BYTES:
        raise ValueError('Recovery archive exceeds its size limit.')
    with tarfile.open(plain) as archive:
        members = archive.getmembers()
        names = [m.name for m in members]
        if len(set(names)) != len(names) or 'manifest.json' not in names:
            raise ValueError('Duplicate or missing recovery archive entries.')
        member = archive.getmember('manifest.json')
        if not member.isfile() or member.size > 1024 * 1024:
            raise ValueError('Invalid recovery manifest.')
        manifest_bytes = archive.extractfile(member).read()
        signed = 'manifest.sig' in names
        if signed:
            signature = archive.getmember('manifest.sig')
            if not trusted_keyring or not signature.isfile() or signature.size > 65536:
                raise ValueError('Signed recovery requires a trusted public keyring.')
            verify_manifest(manifest_bytes, archive.extractfile(signature).read(), trusted_keyring, directory)
        elif not allow_unsigned:
            raise ValueError('Unsigned legacy archive requires explicit allow_unsigned approval.')
        manifest = json.loads(manifest_bytes)
        recorded=manifest.get('schema_hashes',{})
        current=schema_hashes()
        # Older snapshots remain restorable with their exact reviewed migration
        # prefix; never silently reinterpret old rows against a newer schema.
        prior=[name for name in current if not name.endswith('_audited_location_corrections.sql')]
        # The correction migration was inserted before information_requests;
        # accept that known previous history as well as current-history prefixes.
        compatible=(len(recorded)>=3
                    and any(list(recorded)==history[:len(recorded)] for history in (list(current),prior))
                    and all(name in current and recorded[name]==current[name] for name in recorded))
        tables=archive_tables(manifest)
        if manifest.get('format') != 1 or not compatible or set(manifest.get('counts', {})) != set(tables):
            raise ValueError('Recovery schema/version does not match this reviewed checkout.')
        expected = {'manifest.json', *manifest['files']}
        if signed:expected.add('manifest.sig')
        if set(names) != expected or sum(m.size for m in members) > MAX_ARCHIVE_BYTES:
            raise ValueError('Unexpected recovery archive entries or size.')
        for m in members:
            parts = Path(m.name).parts
            if not m.isfile() or Path(m.name).is_absolute() or '..' in parts or m.size > MAX_ARCHIVE_BYTES:
                raise ValueError('Unsafe recovery archive entry.')
            allowed = m.name in {'manifest.json','manifest.sig'} or m.name in {'tables/' + t + '.jsonl' for t in tables}
            allowed = allowed or (len(parts) == 2 and parts[0] == 'objects' and parts[1] not in {'.', '..'})
            if not allowed:
                raise ValueError('Unrecognized recovery archive path.')
            target = directory / m.name
            target.parent.mkdir(mode=0o700, exist_ok=True)
            with target.open('xb') as out:
                target.chmod(0o600)
                shutil.copyfileobj(archive.extractfile(m), out, length=1024 * 1024)
            if m.name not in {'manifest.json','manifest.sig'} and hashlib.sha256(target.read_bytes()).hexdigest() != manifest['files'][m.name]:
                raise ValueError('Recovery archive checksum mismatch.')
    plain.unlink()
    # Checksums alone cannot prove that all referenced evidence was packaged.
    references=set()
    for line in (directory/'tables/media_assets.jsonl').read_text().splitlines():
        row=json.loads(line)
        if row['state']=='expired':continue
        if row['state']=='ready' and not all(row.get(k) for k in ('object_key','derivative_key','sha256')):
            raise ValueError('Ready media lacks recoverable metadata.')
        for field in ('object_key','derivative_key'):
            key_name=row.get(field)
            if not key_name:continue
            name='objects/'+key_name
            if name not in manifest['files']:raise ValueError('Referenced evidence missing from archive.')
            references.add(name)
            if field=='object_key' and row.get('sha256') and manifest['files'][name]!=row['sha256']:
                raise ValueError('Original evidence checksum mismatch.')
    if references!={name for name in manifest['files'] if name.startswith('objects/')}:
        raise ValueError('Unexpected unreferenced evidence in recovery archive.')
    return manifest


def restore_rows(connection, directory, manifest):
    if connection.execute('SELECT EXISTS(SELECT 1 FROM shield.tenants)').fetchone()[0]:
        raise ValueError('Restore destination is not empty.')
    connection.execute('SET LOCAL search_path=shield,extensions,public')
    has_geo=any(name.endswith('_geofencing.sql') for name in manifest.get('schema_hashes',{}))
    for table in archive_tables(manifest):
        count = 0
        query = sql.SQL('INSERT INTO shield.{} SELECT * FROM jsonb_populate_record(NULL::shield.{},%s)').format(sql.Identifier(table),sql.Identifier(table))
        with (directory / 'tables' / (table + '.jsonl')).open() as stream:
            batch = []
            for line in stream:
                row=json.loads(line)
                if not has_geo and table=='sites':
                    row.setdefault('buffer_m',500);row.setdefault('boundary_source','')
                elif not has_geo and table=='reports':
                    row.setdefault('geofence_status','unconfigured')
                batch.append((Jsonb(row),)); count += 1
                if len(batch) == 100:
                    connection.cursor().executemany(query, batch); batch.clear()
            if batch:connection.cursor().executemany(query,batch)
        if count != manifest['counts'][table] or connection.execute(sql.SQL('SELECT count(*) FROM shield.{}').format(sql.Identifier(table))).fetchone()[0] != count:
            raise ValueError('Restored row count mismatch.')
    connection.execute("SELECT setval('shield.change_log_id_seq',GREATEST(COALESCE(max(id),0)+1,1),false) FROM shield.change_log")


def verify_local(admin_dsn, archive, key, work, trusted_keyring=None, allow_unsigned=False):
    if urlsplit(admin_dsn).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        raise ValueError('Recovery drill requires an explicitly local disposable database.')
    directory = work / 'verified'
    manifest = unpack(archive, directory, key, trusted_keyring, allow_unsigned)
    name = 'shield_recovery_' + uuid.uuid4().hex[:12]
    target = admin_dsn.rsplit('/',1)[0] + '/' + name
    roles = [name + '_app', name + '_worker']
    with psycopg.connect(admin_dsn,autocommit=True) as c:
        c.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        with psycopg.connect(target) as c:
            c.execute("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,is_anonymous boolean DEFAULT false,banned_until timestamptz,deleted_at timestamptz); CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$; CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])")
            for role in ['anon','authenticated']:
                if not c.execute('SELECT 1 FROM pg_roles WHERE rolname=%s',(role,)).fetchone():c.execute(sql.SQL('CREATE ROLE {} NOLOGIN').format(sql.Identifier(role)))
            for migration in sorted((ROOT/'supabase/migrations').glob('*.sql')):
                if migration.name not in manifest['schema_hashes']:continue
                c.execute(migration.read_text().replace('shield_app',roles[0]).replace('shield_worker',roles[1]))
            with (directory/'tables/users.jsonl').open() as stream:
                for line in stream:
                    row=json.loads(line)
                    if row.get('auth_user_id'):
                        c.execute('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(%s,%s,now())',(row['auth_user_id'],row['identifier']))
            restore_rows(c,directory,manifest)
            checks=c.execute("SELECT count(*),bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='shield' AND relkind='r'").fetchone()
            expected_rls=30 if 'sensitive_places' in archive_tables(manifest) else 29 if 'private_exports' in archive_tables(manifest) else 25 if 'site_config_owners' in archive_tables(manifest) else 20 if 'membership_changes' in archive_tables(manifest) else 19
            if any(name.endswith('_worker_trigger_replay_guard.sql') for name in manifest['schema_hashes']):expected_rls+=1
            if 'site_config_decisions' in archive_tables(manifest):expected_rls+=2
            if any(name.endswith('_committed_report_sync.sql') for name in manifest['schema_hashes']):expected_rls+=1
            if 'location_corrections' in archive_tables(manifest):expected_rls+=1
            if 'information_requests' in archive_tables(manifest):expected_rls+=1
            if 'geofence_proposals' in archive_tables(manifest):expected_rls+=1
            if 'telemetry_roads' in archive_tables(manifest):expected_rls+=2
            if 'sensor_readings' in archive_tables(manifest):expected_rls+=3
            if 'hardware_partners' in archive_tables(manifest):expected_rls+=2
            if checks != (expected_rls,True):raise ValueError('Restored RLS controls differ.')
        return {'status':'passed','counts':manifest['counts'],'objects_verified':len([x for x in manifest['files'] if x.startswith('objects/')]),'managed_auth_restored':False,'rls_tables':expected_rls}
    finally:
        with psycopg.connect(admin_dsn,autocommit=True) as c:
            c.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
            for role in roles:c.execute(sql.SQL('DROP ROLE IF EXISTS {}').format(sql.Identifier(role)))


def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['init-key','capture','verify-local'])
    parser.add_argument('--archive',type=Path)
    parser.add_argument('--key-file',type=Path,required=True)
    parser.add_argument('--signing-key',help='Full GPG signing-key fingerprint for capture.')
    parser.add_argument('--trusted-keyring',type=Path,help='Pinned public-key export used by gpgv.')
    parser.add_argument('--allow-unsigned',action='store_true',help='Explicit legacy-archive recovery exception.')
    args=parser.parse_args()
    if args.command=='init-key':
        init_key(args.key_file)
        print('Owner-only recovery key created; retain a separate protected copy.')
        return
    if not args.archive:parser.error('--archive is required for capture/verify-local')
    if args.command=='capture' and not args.signing_key:parser.error('--signing-key is required for capture')
    if args.command=='verify-local' and not args.trusted_keyring and not args.allow_unsigned:parser.error('--trusted-keyring is required unless explicitly recovering an unsigned legacy archive')
    args.archive.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if args.command=='verify-local' and not args.key_file.exists():raise ValueError('Existing recovery key is required.')
    key=private_key(args.key_file)
    with tempfile.TemporaryDirectory(prefix='recovery-',dir=args.archive.parent) as scratch:
        work=Path(scratch)
        if args.command=='capture':
            store=SupabaseObjects(os.environ['SUPABASE_URL'],os.environ['SUPABASE_SECRET_KEY'])
            manifest=capture(os.environ['DATABASE_URL'],store,work/'snapshot')
            package(work/'snapshot',args.archive,key,args.signing_key)
            print(json.dumps({'status':'captured','counts':manifest['counts'],'files':len(manifest['files']),'encrypted':True,'signed':True,'contains_personal_data':True}))
        else:print(json.dumps(verify_local(os.environ['ADMIN_DATABASE_URL'],args.archive,key,work,args.trusted_keyring,args.allow_unsigned)))


if __name__=='__main__':
    try:main()
    except Exception:raise SystemExit('Recovery operation failed; inspect private diagnostics/configuration. No live restore was attempted.') from None
