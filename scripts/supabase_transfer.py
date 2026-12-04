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
        if any(target.execute(sql.SQL('SELECT EXISTS(SELECT 1 FROM shield.{})').format(sql.Identifier(name))).fetchone()[0] for name in TABLES):
            raise RuntimeError('Target is not empty. No transfer performed; reconcile the existing target first.')
        assets=source.execute("SELECT object_key,derivative_key FROM public.media_assets WHERE state<>'expired'").fetchall()
        keys=sorted({key for asset in assets for key in asset if key})
        for key in keys:
            if not source_objects.exists(key):raise RuntimeError('A referenced source file is missing. Repair the source backup before transfer.')
        if not apply:return {'mode':'dry-run','source_counts':counts,'referenced_objects':len(keys),'target_empty':True}
        manifest={}
        for key in keys:
            data=source_objects.read(key);checksum=hashlib.sha256(data).hexdigest()
            # Preserve source MIME from its validated reservation; derivative bytes are JPEG.
            row=source.execute('SELECT mime FROM public.media_assets WHERE object_key=%s LIMIT 1',(key,)).fetchone()
            mime=row[0] if row else 'image/jpeg'
            if not store.exists(key):store.write(key,data,mime)
            if hashlib.sha256(store.read(key)).hexdigest()!=checksum:raise RuntimeError('Transferred object checksum mismatch; database copy was rolled back.')
            manifest[key]=checksum
        target.execute('SET LOCAL search_path=shield,extensions,public')
        for name in TABLES:
            columns=[row[0] for row in source.execute("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=%s ORDER BY ordinal_position",(name,))]
            selected=[sql.SQL("'supabase-managed' AS password_hash") if name=='users' and c=='password_hash' else sql.Identifier(c) for c in columns]
            # Live sessions, password hashes and Auth credentials are not copied.
            query=sql.SQL('COPY (SELECT {} FROM public.{}) TO STDOUT').format(sql.SQL(',').join(selected),sql.Identifier(name))
            insert=sql.SQL('COPY shield.{} ({}) FROM STDIN').format(sql.Identifier(name),sql.SQL(',').join(map(sql.Identifier,columns)))
            with source.cursor().copy(query) as reader,target.cursor().copy(insert) as writer:
                for block in reader:writer.write(block)
            if target.execute(sql.SQL('SELECT count(*) FROM shield.{}').format(sql.Identifier(name))).fetchone()[0]!=counts[name]:
                raise RuntimeError('Transferred row counts differ; target transaction rolled back.')
        # Confirm mandatory bytes from the target metadata, not only the source loop.
        target_keys={key for row in target.execute("SELECT object_key,derivative_key FROM shield.media_assets WHERE state<>'expired'") for key in row if key}
        if target_keys!=set(manifest):raise RuntimeError('Transferred media references differ; target transaction rolled back.')
    return {'mode':'applied','counts_verified':counts,'object_checksums_verified':len(manifest),'source_preserved':True}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    backend=SupabaseObjects(os.environ['SUPABASE_URL'],os.environ['SUPABASE_SECRET_KEY'],os.environ.get('SUPABASE_STORAGE_BUCKET','shield-evidence'))
    try:result=transfer(os.environ['SOURCE_ADMIN_DATABASE_URL'],os.environ['SUPABASE_ADMIN_DATABASE_URL'],backend,args.apply)
    except Exception:raise SystemExit('Transfer did not complete. Source was preserved. Inspect database/storage access and the target state; no runtime was switched.') from None
    print(json.dumps(result))
