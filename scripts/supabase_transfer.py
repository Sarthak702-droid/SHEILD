"""Verified copy into an EMPTY Supabase SHIELD schema; dry-run unless --apply.

Does not delete source data, transfer local sessions, provision Auth users, or switch runtime.
Credentials are read from environment and never printed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import psycopg
from psycopg import sql
from backend.app.object_store import LocalObjects,SupabaseObjects

TABLES=['tenants','sites','users','memberships','devices','reports','cases','tasks','results','media_assets','evidence_links','case_events','audit_events','sync_operations','jobs','change_log']

def transfer(source_url,target_url,store,apply=False,media_root=None):
    source_objects=LocalObjects(media_root or Path(__file__).resolve().parents[1]/'.runtime/media')
    with psycopg.connect(source_url) as source,psycopg.connect(target_url) as target:
        source.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        target.execute('SELECT pg_advisory_xact_lock(730195)')
        counts={name:source.execute(sql.SQL('SELECT count(*) FROM public.{}').format(sql.Identifier(name))).fetchone()[0] for name in TABLES}
        bound_auth_users=source.execute('SELECT count(*) FROM public.users WHERE auth_user_id IS NOT NULL').fetchone()[0]
        if any(target.execute(sql.SQL('SELECT EXISTS(SELECT 1 FROM shield.{})').format(sql.Identifier(name))).fetchone()[0] for name in TABLES):
            raise RuntimeError('Target is not empty. No transfer performed; reconcile the existing target first.')
        assets=source.execute("SELECT object_key,derivative_key,sha256,mime FROM public.media_assets WHERE state<>'expired'").fetchall()
        originals={row[0]:(row[2],row[3]) for row in assets if row[0]}
        keys=sorted({key for row in assets for key in row[:2] if key})
        for key in keys:
            if not source_objects.exists(key):raise RuntimeError('A referenced source file is missing. Repair the source backup before transfer.')
        if not apply:return {'mode':'dry-run','source_counts':counts,'bound_auth_users':bound_auth_users,'referenced_objects':len(keys),'target_empty':True}
        manifest={}
        for key in keys:
            data=source_objects.read(key);checksum=hashlib.sha256(data).hexdigest()
            recorded_sha,mime=originals.get(key,(None,'image/jpeg'))
            if recorded_sha and checksum!=recorded_sha:
                raise RuntimeError('Source original checksum mismatch against media_assets.sha256; transfer aborted.')
            if not store.exists(key):store.write(key,data,mime)
            if hashlib.sha256(store.read(key)).hexdigest()!=checksum:raise RuntimeError('Transferred object checksum mismatch; database copy was rolled back.')
            manifest[key]=checksum
        target.execute('SET LOCAL search_path=shield,extensions,public')
        for name in TABLES:
            columns=[row[0] for row in source.execute("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=%s ORDER BY ordinal_position",(name,))]
            selected=[
                sql.SQL("'supabase-managed' AS password_hash") if name=='users' and c=='password_hash'
                else sql.SQL('NULL::uuid AS auth_user_id') if name=='users' and c=='auth_user_id'
                else sql.Identifier(c)
                for c in columns
            ]
            # Live sessions, password hashes and Auth credentials are not copied.
            query=sql.SQL('COPY (SELECT {} FROM public.{}) TO STDOUT').format(sql.SQL(',').join(selected),sql.Identifier(name))
            insert=sql.SQL('COPY shield.{} ({}) FROM STDIN').format(sql.Identifier(name),sql.SQL(',').join(map(sql.Identifier,columns)))
            with source.cursor().copy(query) as reader,target.cursor().copy(insert) as writer:
                for block in reader:writer.write(block)
            if target.execute(sql.SQL('SELECT count(*) FROM shield.{}').format(sql.Identifier(name))).fetchone()[0]!=counts[name]:
                raise RuntimeError('Transferred row counts differ; target transaction rolled back.')
        # COPY preserves explicit serial IDs; advance the sequence before the first hosted write.
        sequence=target.execute("SELECT pg_get_serial_sequence('shield.change_log','id')").fetchone()[0]
        target.execute('SELECT setval(%s::regclass,GREATEST(COALESCE(max(id),0)+1,1),false) FROM shield.change_log',(sequence,))
        # Confirm mandatory bytes from the target metadata, not only the source loop.
        target_keys={key for row in target.execute("SELECT object_key,derivative_key FROM shield.media_assets WHERE state<>'expired'") for key in row if key}
        if target_keys!=set(manifest):raise RuntimeError('Transferred media references differ; target transaction rolled back.')
    return {'mode':'applied','counts_verified':counts,'bound_auth_users_cleared':bound_auth_users,'object_checksums_verified':len(manifest),'source_preserved':True}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    bucket=os.environ.get('SUPABASE_STORAGE_BUCKET','shield-evidence')
    if bucket!='shield-evidence':raise SystemExit('Only the private shield-evidence bucket is supported.')
    backend=SupabaseObjects(os.environ['SUPABASE_URL'],os.environ['SUPABASE_SECRET_KEY'],bucket)
    try:result=transfer(os.environ['SOURCE_ADMIN_DATABASE_URL'],os.environ['SUPABASE_ADMIN_DATABASE_URL'],backend,args.apply)
    except Exception:raise SystemExit('Transfer did not complete. Source was preserved. Inspect database/storage access and the target state; no runtime was switched.') from None
    print(json.dumps(result))
