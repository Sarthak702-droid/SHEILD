"""Signed, encrypted, actor-scoped report sync without exposing tenant watermarks."""
import base64,hashlib,hmac,json,secrets,time
from fastapi import APIRouter,Depends
from .db import one,rows
from .security import authorized_transaction,actor,fail,safe,KEY,digest,operational
router=APIRouter(prefix='/api/v1/sync')
TTL=7*24*3600

def _keystream(nonce:bytes,length:int)->bytes:
    out=bytearray();counter=0
    while len(out)<length:
        out.extend(hmac.new(KEY,b'sync-enc-v2:'+nonce+counter.to_bytes(4,'big'),hashlib.sha256).digest())
        counter+=1
    return bytes(out[:length])

def encode(value):
    nonce=secrets.token_bytes(16)
    plaintext=json.dumps(value,separators=(',',':')).encode()
    ciphertext=bytes(a^b for a,b in zip(plaintext,_keystream(nonce,len(plaintext))))
    body=base64.urlsafe_b64encode(nonce+ciphertext).decode().rstrip('=')
    return body+'.'+hmac.new(KEY,('sync-v2:'+body).encode(),hashlib.sha256).hexdigest()

def decode(value):
    try:
        if len(value)>3000:raise ValueError()
        body,signature=value.split('.')
        if not hmac.compare_digest(signature,hmac.new(KEY,('sync-v2:'+body).encode(),hashlib.sha256).hexdigest()):raise ValueError()
        raw=base64.urlsafe_b64decode(body+'='*(-len(body)%4))
        if len(raw)<17:raise ValueError()
        nonce,ciphertext=raw[:16],raw[16:]
        plaintext=bytes(a^b for a,b in zip(ciphertext,_keystream(nonce,len(ciphertext))))
        state=json.loads(plaintext.decode('utf-8'))
        if state['expires']<time.time():raise ValueError()
        return state
    except (ValueError,KeyError,TypeError,UnicodeDecodeError):fail(409,'Sync cursor expired. Refresh your saved reports.')

@router.get('/changes')
def changes(since:str|None=None,u=Depends(actor)):
    from .main import report_view
    with authorized_transaction(u,repeatable_read=True) as c:
        scope=digest({'actor':u['id'],'tenant':u['tenant_id'],'memberships':sorted((str(m['site_id']),m['role']) for m in u['memberships'])})
        sites=[m['site_id'] for m in u['memberships'] if operational(u,m['site_id'])]
        head=one(c,'SELECT sequence FROM sync_heads WHERE tenant_id=%s',(u['tenant_id'],))
        high=head['sequence'] if head else 0
        state=decode(since) if since else {'scope':scope,'sequence':high,'full':True,'anchor':None,'expires':int(time.time())+TTL}
        if state['scope']!=scope:fail(409,'Your site access changed. Refresh your saved reports.')
        full=state.get('full',False);more=False
        if full:
            anchor=state.get('anchor')
            data=rows(c,'SELECT * FROM reports WHERE reporter_id=%s AND site_id=ANY(%s::uuid[]) AND (%s::timestamptz IS NULL OR (received_at,id)>(%s::timestamptz,%s::uuid)) ORDER BY received_at,id LIMIT 21',(u['id'],sites,anchor[0] if anchor else None,anchor[0] if anchor else None,anchor[1] if anchor else None))
            more=len(data)>20;data=data[:20]
            state['full']=more
            state['anchor']=[data[-1]['received_at'].isoformat(),str(data[-1]['id'])] if more else None
        else:
            scanned=rows(c,'SELECT entity_id,commit_sequence FROM change_log WHERE commit_sequence>%s ORDER BY commit_sequence LIMIT 101',(state['sequence'],))
            more=len(scanned)>100;scanned=scanned[:100]
            ids=[row['entity_id'] for row in scanned]
            data=rows(c,'SELECT DISTINCT r.* FROM reports r LEFT JOIN cases ca ON ca.primary_report_id=r.id WHERE r.reporter_id=%s AND r.site_id=ANY(%s::uuid[]) AND (r.id=ANY(%s::uuid[]) OR ca.id=ANY(%s::uuid[])) ORDER BY r.received_at,r.id',(u['id'],sites,ids,ids))
            state['sequence']=scanned[-1]['commit_sequence'] if more else high
            state['expires']=int(time.time())+TTL
        result=[report_view(c,u,r) for r in data]
    return {'data':safe(result),'cursor':encode(state),'has_more':more,'reset':since is None}
