"""Back up and restore this isolated local demo into a disposable database; never overwrite the running database."""
import hashlib,json,os,shutil,subprocess,time,uuid
from pathlib import Path
import psycopg
from psycopg import sql
R=Path(__file__).resolve().parents[1];start=time.monotonic();backup=R/'.runtime/backups'/time.strftime('%Y%m%d-%H%M%S');backup.mkdir(parents=True)
container='shield-m0-postgres-1';dump=backup/'shield.dump'
with dump.open('wb') as out:subprocess.run(['docker','exec',container,'pg_dump','-U','shield_owner','-d','shield','-Fc'],stdout=out,check=True)
if (R/'.runtime/media').exists():shutil.copytree(R/'.runtime/media',backup/'media')
restore='shield_restore_'+uuid.uuid4().hex[:12]
url=os.environ['ADMIN_DATABASE_URL'];target=url.rsplit('/',1)[0]+'/'+restore
with psycopg.connect(url,autocommit=True) as c:c.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(restore)))
try:
 with dump.open('rb') as inp:subprocess.run(['docker','exec','-i',container,'pg_restore','-U','shield_owner','-d',restore,'--exit-on-error'],stdin=inp,check=True)
 with psycopg.connect(target,row_factory=psycopg.rows.dict_row) as c:
  counts={t:c.execute(sql.SQL('SELECT count(*) AS n FROM {}').format(sql.Identifier(t))).fetchone()['n'] for t in ['reports','cases','case_events','tasks','media_assets']}
  files=c.execute("SELECT object_key,derivative_key,sha256 FROM media_assets WHERE state='ready'").fetchall()
  for f in files:
   original=backup/'media'/f['object_key'];assert original.is_file()
   assert hashlib.sha256(original.read_bytes()).hexdigest()==f['sha256']
   assert (backup/'media'/f['derivative_key']).is_file()
  policies=c.execute("SELECT count(*) AS n FROM pg_policies WHERE policyname='scoped'").fetchone()['n'];assert policies==13
  c.execute('SET ROLE shield_app');assert c.execute('SELECT count(*) AS n FROM reports').fetchone()['n']==0
 result={'status':'passed','scope':'Disposable local demo restore; no RPO/RTO promise','counts':counts,'ready_media_verified':len(files),'rls_policies':policies,'duration_seconds':round(time.monotonic()-start,2),'backup':str(backup.relative_to(R))}
 (R/'.runtime/restore-result.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
finally:
 with psycopg.connect(url,autocommit=True) as c:c.execute(sql.SQL('DROP DATABASE {}').format(sql.Identifier(restore)))
