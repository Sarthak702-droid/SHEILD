"""Back up and restore this isolated local demo into a disposable database; never overwrite the running database."""
import hashlib,json,os,shutil,subprocess,time,uuid
from pathlib import Path
from urllib.parse import parse_qs,urlsplit,urlunsplit
import psycopg
from psycopg import sql
R=Path(__file__).resolve().parents[1]
def _container_exists(cli:str,name:str)->bool:
 if not shutil.which(cli):return False
 cmd=[cli,'container','exists',name] if cli=='podman' else [cli,'container','inspect',name]
 return subprocess.run(cmd,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
def _compose_container(cli:str)->str|None:
 if not shutil.which(cli):return None
 proc=subprocess.run([cli,'compose','-f',str(R/'infra/compose.yaml'),'ps','-q','postgres'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
 cid=proc.stdout.strip().splitlines()[0].strip() if proc.returncode==0 and proc.stdout.strip() else ''
 return cid or None
def _resolve_container()->tuple[str,str]:
 clis=[env] if (env:=os.environ.get('SHIELD_CONTAINER_CLI')) else ['podman','docker']
 explicit=os.environ.get('SHIELD_POSTGRES_CONTAINER')
 candidates=[explicit] if explicit else ['shield-m0-postgres-1','shield-m0_postgres_1']
 for cli in clis:
  for name in candidates:
   if _container_exists(cli,name):return cli,name
  if not explicit and (cid:=_compose_container(cli)):return cli,cid
 raise RuntimeError(f"Postgres container ({', '.join(candidates)}) was not found under {', '.join(clis)}.")
os.umask(0o077)
start=time.monotonic();backup=R/'.runtime/backups'/time.strftime('%Y%m%d-%H%M%S');backup.mkdir(mode=0o700,parents=True);backup.chmod(0o700);backup.parent.chmod(0o700)
cli,container=_resolve_container();dump=backup/'shield.dump'
with dump.open('wb') as out:subprocess.run([cli,'exec',container,'pg_dump','-U','shield_owner','-d','shield','-Fc'],stdout=out,check=True)
if (R/'.runtime/media').exists():
 shutil.copytree(R/'.runtime/media',backup/'media')
 for path in (backup/'media').rglob('*'):path.chmod(0o700 if path.is_dir() else 0o600)
restore='shield_restore_'+uuid.uuid4().hex[:12]
url=os.environ['ADMIN_DATABASE_URL']
endpoint=urlsplit(url)
if endpoint.scheme not in ('postgres','postgresql') or endpoint.hostname not in ('127.0.0.1','localhost','::1') or {'host','hostaddr','service'}&{k.lower() for k in parse_qs(endpoint.query)}:
 raise ValueError('restore_check.py requires a loopback ADMIN_DATABASE_URL without libpq host overrides.')
target=urlunsplit((endpoint.scheme,endpoint.netloc,'/'+restore,endpoint.query,endpoint.fragment))
with psycopg.connect(url,autocommit=True) as c:c.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(restore)))
try:
 with dump.open('rb') as inp:subprocess.run([cli,'exec','-i',container,'pg_restore','-U','shield_owner','-d',restore,'--exit-on-error'],stdin=inp,check=True)
 with psycopg.connect(target,row_factory=psycopg.rows.dict_row) as c:
  counts={t:c.execute(sql.SQL('SELECT count(*) AS n FROM {}').format(sql.Identifier(t))).fetchone()['n'] for t in ['reports','cases','case_events','tasks','media_assets']}
  files=c.execute("SELECT state,object_key,derivative_key,sha256 FROM media_assets WHERE state='ready' OR (state<>'expired' AND (object_key IS NOT NULL OR derivative_key IS NOT NULL))").fetchall()
  manifest={}
  for f in files:
   if f['state']=='ready' and not (f['object_key'] and f['derivative_key'] and f['sha256']):raise RuntimeError('Ready media lacks recoverable metadata.')
   for key in [f['object_key'],f['derivative_key']]:
    if not key:continue
    restored=(backup/'media'/key).resolve();live=(R/'.runtime/media'/key).resolve()
    restored.relative_to((backup/'media').resolve());live.relative_to((R/'.runtime/media').resolve())
    assert restored.is_file() and live.is_file()
    checksum=hashlib.sha256(restored.read_bytes()).hexdigest();assert checksum==hashlib.sha256(live.read_bytes()).hexdigest();manifest[key]=checksum
    if key==f['object_key'] and f['sha256']:assert checksum==f['sha256']
  (backup/'referenced-media-sha256.json').write_text(json.dumps(manifest,indent=2))
  has_geo=c.execute("SELECT to_regclass('public.sensitive_places') IS NOT NULL AS present").fetchone()['present']
  has_governance=c.execute("SELECT to_regclass('public.site_config_decisions') IS NOT NULL AS present").fetchone()['present']
  has_sync=c.execute("SELECT to_regclass('public.sync_heads') IS NOT NULL AS present").fetchone()['present']
  has_info=c.execute("SELECT to_regclass('public.information_requests') IS NOT NULL AS present").fetchone()['present']
  has_corrections=c.execute("SELECT to_regclass('public.location_corrections') IS NOT NULL AS present").fetchone()['present']
  policies=c.execute("SELECT count(*) AS n FROM pg_policies WHERE policyname='scoped'").fetchone()['n'];assert policies==(23 if has_geo else 22)+(2 if has_governance else 0)+(1 if has_sync else 0)+(1 if has_corrections else 0)+(1 if has_info else 0)
  c.execute('SET ROLE shield_app');assert c.execute('SELECT count(*) AS n FROM reports').fetchone()['n']==0
 result={'status':'passed','scope':'Disposable local demo restore; all nonexpired referenced source/derivative objects verified; no RPO/RTO promise','counts':counts,'ready_media_verified':sum(f['state']=='ready' for f in files),'referenced_objects_verified':len(manifest),'rls_policies':policies,'duration_seconds':round(time.monotonic()-start,2),'backup':str(backup.relative_to(R))}
 (R/'.runtime/restore-result.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
finally:
 with psycopg.connect(url,autocommit=True) as c:c.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(restore)))
