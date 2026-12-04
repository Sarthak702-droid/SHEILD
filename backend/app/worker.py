"""Bounded private-media jobs. Lease ownership fences both authoritative rows and object pointers."""
import hashlib,os,time,uuid,warnings
from io import BytesIO
from pathlib import Path
from PIL import Image,ImageOps,UnidentifiedImageError
from .db import transaction,one,rows,ROOT
TENANTS=[uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/'+n) for n in ['sammarth','other']]
MEDIA=Path(os.environ.get('MEDIA_ROOT',ROOT/'.runtime/media'));MEDIA.mkdir(parents=True,exist_ok=True)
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
        c.execute('UPDATE media_assets SET state=%s,derivative_key=%s,sha256=%s,rejection_reason=%s WHERE id=%s',('ready' if success else 'rejected',key,sha,error,job['media_id']))
        c.execute("UPDATE jobs SET status=%s,locked_until=NULL,last_error_code=%s WHERE id=%s",('completed' if success else 'failed',None if success else 'invalid_media',job['id']))
        return True

def process(job):
    output=None
    try:
        with transaction(job['tenant_id']) as c:m=one(c,'SELECT * FROM media_assets WHERE id=%s',(job['media_id'],))
        data=(MEDIA/m['object_key']).read_bytes()
        if len(data)!=m['size_bytes'] or len(data)>5242880:raise ValueError('Photo size failed validation.')
        sha=hashlib.sha256(data).hexdigest()
        if m['claimed_sha256'] and sha!=m['claimed_sha256']:raise ValueError('Photo checksum differs from the reserved input.')
        with warnings.catch_warnings():
            warnings.simplefilter('error',Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as im:
                if im.format not in ['JPEG','PNG'] or Image.MIME[im.format]!=m['mime']:raise ValueError('Photo bytes do not match the permitted file format.')
                im.verify()
            with Image.open(BytesIO(data)) as im:
                im=ImageOps.exif_transpose(im).convert('RGB');im.thumbnail((1600,1600))
                output=MEDIA/(str(job['id'])+'-'+str(job['lease_token'])+'.jpg')
                im.save(output,'JPEG',quality=82)
        if not publish(job,True,output.name,sha):output.unlink(missing_ok=True)
    except (ValueError,UnidentifiedImageError,Image.DecompressionBombError,Image.DecompressionBombWarning,OSError) as exc:
        if output:output.unlink(missing_ok=True)
        publish(job,False,error='Photo could not be validated. Replace it with a valid JPEG or PNG.')
    except Exception:
        if output:output.unlink(missing_ok=True)
        with transaction(job['tenant_id']) as c:
            c.execute("UPDATE jobs SET status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'pending' END,available_at=now()+interval '5 seconds',last_error_code='transient_worker_failure',locked_until=NULL WHERE id=%s AND lease_token=%s",(job['id'],job['lease_token']))
        raise

def sweep(tenant):
    with transaction(tenant) as c:
        c.execute("UPDATE jobs SET status='failed',last_error_code='retry_exhausted' WHERE status='running' AND locked_until<now() AND attempts>=5")
        c.execute("UPDATE media_assets SET state='rejected',rejection_reason='Processing exhausted retries. Replace the photo; report metadata is retained.' WHERE state='quarantined' AND EXISTS(SELECT 1 FROM jobs WHERE jobs.media_id=media_assets.id AND jobs.status='failed')")
        c.execute("UPDATE media_assets SET state='expired' WHERE state IN ('reserved','uploading') AND created_at<now()-interval '24 hours'")
    # Collect all configured tenant references before removing old attempt/orphan objects.
    referenced=set()
    for scope in TENANTS:
        with transaction(scope) as c:
            referenced.update(r['key'] for r in rows(c,"SELECT object_key AS key FROM media_assets WHERE state<>'expired' UNION SELECT derivative_key AS key FROM media_assets WHERE derivative_key IS NOT NULL") if r['key'])
    for file in MEDIA.iterdir():
        if file.is_file() and file.name not in referenced and time.time()-file.stat().st_mtime>72*3600:
            file.unlink(missing_ok=True)

def once():
    did=False
    for t in TENANTS:
        j=claim(t)
        if j:process(j);did=True
    return did
if __name__=='__main__':
    ticks=0
    while True:
        try:
            if not once():time.sleep(.4)
            ticks+=1
            if ticks%300==0:
                for t in TENANTS:sweep(t)
        except Exception:
            print('Worker transient failure; durable job retained.',flush=True);time.sleep(2)
