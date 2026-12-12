"""Bounded private-media jobs. Lease ownership fences both authoritative rows and object pointers."""
import hashlib,json,os,struct,time,uuid,warnings,zlib
import httpx
from io import BytesIO
from pathlib import Path
from PIL import Image,ImageOps,UnidentifiedImageError
from .db import transaction,one,rows,ROOT
from .object_store import configured_store,LocalObjects
TENANTS=[uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/'+n) for n in ['sammarth','other']]
MEDIA=Path(os.environ.get('MEDIA_ROOT',ROOT/'.runtime/media'));MEDIA.mkdir(parents=True,exist_ok=True)
OBJECTS=configured_store(MEDIA)
Image.MAX_IMAGE_PIXELS=20_000_000

def claim(tenant):
    with transaction(tenant) as c:
        row=one(c,"SELECT * FROM jobs WHERE (status='pending' OR (status='running' AND locked_until<now())) AND attempts<5 AND available_at<=now() ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1")
        if not row:return None
        token=uuid.uuid4()
        c.execute("UPDATE jobs SET status='running',attempts=attempts+1,lease_token=%s,locked_until=now()+interval '30 seconds' WHERE id=%s",(token,row['id']))
        row.update(lease_token=token,attempts=row['attempts']+1)
        return row

def publish(job,success,key=None,sha=None,error=None):
    with transaction(job['tenant_id']) as c:
        current=one(c,"SELECT * FROM jobs WHERE id=%s AND status='running' AND lease_token=%s AND locked_until>now() FOR UPDATE",(job['id'],job['lease_token']))
        if not current:return False
        c.execute('UPDATE media_assets SET state=%s,derivative_key=%s,sha256=%s,rejection_reason=%s,validated_at=clock_timestamp() WHERE id=%s',('ready' if success else 'rejected',key,sha,error,current['media_id']))
        c.execute("UPDATE jobs SET status=%s,locked_until=NULL,last_error_code=%s WHERE id=%s",('completed' if success else 'failed',None if success else 'invalid_media',job['id']))
        return True

def retry(job):
    with transaction(job['tenant_id']) as c:
        current=one(c,"SELECT * FROM jobs WHERE id=%s AND status='running' AND lease_token=%s AND locked_until>now() FOR UPDATE",(job['id'],job['lease_token']))
        if not current:return False
        exhausted=current['attempts']>=5
        c.execute("UPDATE jobs SET status=%s,available_at=now()+interval '5 seconds',last_error_code='transient_worker_failure',locked_until=NULL WHERE id=%s",('failed' if exhausted else 'pending',job['id']))
        if exhausted:c.execute("UPDATE media_assets SET state='rejected',rejection_reason='Processing exhausted retries. Replace the photo; report metadata is retained.' WHERE id=%s",(current['media_id'],))
        return True

def process(job):
    output=None;publication_attempted=False
    try:
        with transaction(job['tenant_id']) as c:m=one(c,'SELECT * FROM media_assets WHERE id=%s',(job['media_id'],))
        data=OBJECTS.read(m['object_key'])
        if len(data)!=m['size_bytes'] or len(data)>5242880:raise ValueError('Photo size failed validation.')
        sha=hashlib.sha256(data).hexdigest()
        if m['claimed_sha256'] and sha!=m['claimed_sha256']:raise ValueError('Photo checksum differs from the reserved input.')
        with warnings.catch_warnings():
            warnings.simplefilter('error',Image.DecompressionBombWarning)
            try:
                with Image.open(BytesIO(data)) as im:
                    if im.format not in ['JPEG','PNG'] or Image.MIME[im.format]!=m['mime']:raise ValueError('Photo bytes do not match the permitted file format.')
                    im.verify()
                with Image.open(BytesIO(data)) as im:
                    im=ImageOps.exif_transpose(im).convert('RGB');im.thumbnail((1600,1600))
                output=str(job['id'])+'-'+str(job['lease_token'])+'.jpg'
                rendered=BytesIO();im.save(rendered,'JPEG',quality=82)
            except (OSError,SyntaxError,EOFError,zlib.error,struct.error,RuntimeError) as exc:raise ValueError('Photo decoding failed.') from exc
            OBJECTS.write(output,rendered.getvalue(),'image/jpeg')
        # Keep attempt bytes after any publication attempt: a lost COMMIT reply
        # can still mean the pointer is committed. Later orphan collection is safe.
        publication_attempted=True
        publish(job,True,output,sha)
        return True
    except (ValueError,UnidentifiedImageError,Image.DecompressionBombError,Image.DecompressionBombWarning):
        if output and not publication_attempted:
            try:OBJECTS.delete(output)
            except OSError:pass
        publish(job,False,error='Photo could not be validated. Replace it with a valid JPEG or PNG.')
        return False
    except Exception as exc:
        if output and not publication_attempted:
            try:OBJECTS.delete(output)
            except OSError:pass
        retry(job)
        print(json.dumps({'event':'worker_job_retry','job_id':str(job['id']),'tenant_id':str(job['tenant_id']),'attempt':job.get('attempts'),'error_type':type(exc).__name__}),flush=True)
        raise

def repair(tenant):
    with transaction(tenant) as c:
        c.execute("UPDATE jobs SET status='failed',last_error_code='retry_exhausted' WHERE status='running' AND locked_until<now() AND attempts>=5")
        c.execute("UPDATE media_assets SET state='rejected',rejection_reason='Processing exhausted retries. Replace the photo; report metadata is retained.' WHERE state='quarantined' AND EXISTS(SELECT 1 FROM jobs WHERE jobs.media_id=media_assets.id AND jobs.status='failed')")
        c.execute("UPDATE media_assets SET state='expired' WHERE state IN ('reserved','uploading') AND created_at<now()-interval '24 hours'")
def sweep(tenant,deadline=None):
    with transaction(tenant) as c:
        c.execute("DELETE FROM private_exports WHERE id IN (SELECT id FROM private_exports WHERE expires_at<=now() ORDER BY expires_at,id LIMIT 100)")
    repair(tenant)
    deadline=deadline if deadline is not None else time.monotonic()+8
    with transaction(tenant) as c:
        expired=rows(c,"SELECT id,size_bytes FROM media_assets WHERE (state='expired' OR (state IN ('ready','rejected') AND created_at<now()-interval '24 hours')) AND upload_parts_cleaned_at IS NULL ORDER BY created_at,id LIMIT 24")
    for asset in expired:
        complete=True
        for offset in range(0,asset['size_bytes'],3145728):
            if time.monotonic()>=deadline:return
            try:OBJECTS.delete(str(asset['id'])+'-part-'+str(offset)+'.upload')
            except OSError:complete=False;break
        if complete:
            with transaction(tenant) as c:
                c.execute("UPDATE media_assets SET upload_parts_cleaned_at=now() WHERE id=%s AND state IN ('expired','ready','rejected')",(asset['id'],))
    # Terminal raw objects are selected through tenant-scoped rows; never list
    # or sweep the remote bucket across tenants. NULL pointers record progress.
    with transaction(tenant) as c:
        raw=rows(c,"SELECT id,object_key FROM media_assets WHERE state IN ('expired','rejected') AND object_key IS NOT NULL AND created_at<now()-interval '24 hours' ORDER BY created_at,id LIMIT 24")
    for asset in raw:
        if time.monotonic()>=deadline:return
        try:OBJECTS.delete(asset['object_key'])
        except OSError:continue
        with transaction(tenant) as c:
            c.execute("UPDATE media_assets SET object_key=NULL WHERE id=%s AND state IN ('expired','rejected') AND object_key=%s",(asset['id'],asset['object_key']))
    if time.monotonic()>=deadline:return
    # Hosted objects use attempt-specific keys. No cross-tenant remote bucket sweep.
    if not isinstance(OBJECTS,LocalObjects):return
    # Collect all configured tenant references before removing old attempt/orphan objects.
    referenced=set()
    with transaction() as c:tenants=[row['id'] for row in rows(c,'SELECT id FROM tenants ORDER BY id')]
    for scope in tenants:
        if time.monotonic()>=deadline:return
        with transaction(scope) as c:
            referenced.update(r['key'] for r in rows(c,"SELECT object_key AS key FROM media_assets WHERE state<>'expired' UNION SELECT derivative_key AS key FROM media_assets WHERE derivative_key IS NOT NULL") if r['key'])
    for file in MEDIA.iterdir():
        if time.monotonic()>=deadline:return
        if file.is_file() and file.name not in referenced and time.time()-file.stat().st_mtime>72*3600:
            file.unlink(missing_ok=True)

def tenant_ids():
    # The local demo loop excludes disposable lease-test tenants. Hosted mode
    # discovers actual tenants instead of carrying the original demo allowlist.
    if os.environ.get('AUTH_MODE')!='supabase' and os.environ.get('SHIELD_LOCAL_DEMO')=='1':return TENANTS
    with transaction() as c:return [row['id'] for row in rows(c,'SELECT id FROM tenants ORDER BY id')]

def telegram_site_routes():
    private=os.environ.get('SHIELD_TELEGRAM_SITE_ROUTES_JSON','')
    return json.loads(private) if private else {}


def telegram_destination(site_id,role):
    routes=telegram_site_routes()
    if routes:return str(routes.get(str(site_id),{}).get(role,'')).strip()
    if os.environ.get('SHIELD_DEPLOYMENT_ENV')=='production':return ''
    key='SHIELD_TELEGRAM_HARDWARE_CHAT_ID' if role=='hardware_partner' else 'SHIELD_TELEGRAM_REVIEWER_CHAT_ID'
    return os.environ.get(key,os.environ.get('SHIELD_TELEGRAM_CHAT_ID','') if role=='reviewer' else '')


def process_sensor_alert(tenant):
    """Commit a single-delivery claim before contacting Telegram; never hold a DB lease across HTTP."""
    token=os.environ.get('SHIELD_TELEGRAM_BOT_TOKEN','')
    routes=telegram_site_routes()
    if not token or (not routes and os.environ.get('SHIELD_DEPLOYMENT_ENV')=='production'):return False
    reviewer_chat=telegram_destination('','reviewer') if not routes else 'scoped'
    hardware_chat=telegram_destination('','hardware_partner') if not routes else 'scoped'
    if not reviewer_chat and not hardware_chat:return False
    reviewer_sites=[site for site,destinations in routes.items() if destinations.get('reviewer')]
    hardware_sites=[site for site,destinations in routes.items() if destinations.get('hardware_partner')]
    with transaction(tenant) as c:
        item=one(c,"""SELECT e.*,d.name,d.source FROM sensor_events e JOIN sensor_devices d ON d.id=e.device_id
            WHERE e.alert_status='pending' AND ((e.kind='dust_spike' AND %s<>'' AND (NOT %s OR e.site_id=ANY(%s::uuid[]))) OR
            (e.kind='fouled_sensor' AND %s<>'' AND (NOT %s OR e.site_id=ANY(%s::uuid[]))))
            ORDER BY e.created_at,e.id FOR UPDATE OF e SKIP LOCKED LIMIT 1""",(reviewer_chat,bool(routes),reviewer_sites,hardware_chat,bool(routes),hardware_sites))
        if not item:return False
        c.execute("UPDATE sensor_events SET alert_status='sending' WHERE id=%s",(item['id'],))
    status='failed'
    try:
        maintenance=item['kind']=='fouled_sensor'
        chat=telegram_destination(item['site_id'],'hardware_partner' if maintenance else 'reviewer')
        warning='DEMO / VIRTUAL MODEL FEED' if item['source']=='virtual_open_meteo' else 'DEVICE ALERT — VERIFY ON SITE'
        message=(f'SHIELD · {warning}\nRecipient role: '+('Hardware partner' if maintenance else 'Reviewer')+'\n'+
            ('Needs Cleaning: fouled_sensor' if maintenance else 'Dust Spike: high inspection priority')+
            f'\nSensor: {item["name"]}\n'+(f'Maintenance ticket: {item["task_id"]}' if maintenance else f'Case: {item["case_id"]}'))
        response=httpx.post(f'https://api.telegram.org/bot{token}/sendMessage',json={'chat_id':chat,'text':message},timeout=8)
        response.raise_for_status()
        if response.json().get('ok') is True:status='sent'
    except (httpx.HTTPError,ValueError):
        pass  # Provider URLs contain secrets; never print exceptions or response bodies.
    with transaction(tenant) as c:
        c.execute('UPDATE sensor_events SET alert_status=%s WHERE id=%s',(status,item['id']))
    return True

def once():
    did=False
    tenants=tenant_ids()
    for t in tenants:
        if process_sensor_alert(t):did=True
        j=claim(t)
        if j:
            did=True
            try:process(j)
            except Exception as exc:
                print(json.dumps({'event':'worker_once_error','job_id':str(j['id']),'tenant_id':str(t),'error_type':type(exc).__name__}),flush=True)
    heartbeat=ROOT/'.runtime/worker-heartbeat'
    heartbeat.parent.mkdir(parents=True,exist_ok=True)
    heartbeat.touch(mode=0o600)
    return did
if __name__=='__main__':
    ticks=0
    while True:
        try:
            if not once():time.sleep(.4)
            ticks+=1
            if ticks%300==0:
                for t in tenant_ids():sweep(t)
        except Exception:
            print('Worker transient failure; durable job retained.',flush=True);time.sleep(2)
