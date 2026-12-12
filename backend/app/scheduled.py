"""Authenticated bounded execution of the existing durable database job queue."""
import hmac
import hashlib
import json
import os
import re
import time
import httpx
from fastapi import HTTPException, Request
from .db import transaction,one


def run_jobs(request:Request):
    secret=os.environ.get('SHIELD_WORKER_TRIGGER_SECRET','')
    provided=request.headers.get('authorization','')
    match=re.fullmatch(r'SHIELD-HMAC ([0-9]{10}):([a-f0-9]{64})',provided)
    valid=False
    if len(secret)>=32 and match and abs(time.time()-int(match[1]))<=90:
        expected=hmac.new(secret.encode(),(match[1]+':shield-worker-v1').encode(),hashlib.sha256).hexdigest()
        valid=hmac.compare_digest(match[2],expected)
    if not valid:
        raise HTTPException(401,'Worker authorization required.')
    # Commit the watermark separately: failed/terminated work must not make a
    # captured signature usable again. The atomic update also fences replicas.
    with transaction() as c:
        accepted=one(c,'UPDATE worker_trigger_state SET last_timestamp=%s WHERE singleton AND last_timestamp<%s RETURNING last_timestamp',(int(match[1]),int(match[1])))
        if not accepted:
            raise HTTPException(401,'Worker authorization was already used or superseded.')
    from . import worker
    lease=acquire_lease()
    if lease is None:return {'processed':0,'busy':True}
    cursor=None
    with transaction() as c:
        row=one(c,'SELECT scheduled_cursor FROM worker_trigger_state WHERE singleton')
        if row:cursor=row.get('scheduled_cursor')
    next_cursor=cursor
    try:
        if hasattr(worker.OBJECTS,'client'):worker.OBJECTS.client.timeout=httpx.Timeout(8)
        deadline=time.monotonic()+35
        if os.environ.get('SHIELD_HOSTED_SENSOR_DEMO_JSON'):
            from .demo_feed import poll_hosted_demo
            try:poll_hosted_demo()
            except Exception as error:print(json.dumps({'event':'hosted_demo_poll_failed','error_type':type(error).__name__}),flush=True)
        processed=0
        attempted=0
        tenants=worker.tenant_ids()
        if tenants and cursor in tenants:
            start=(tenants.index(cursor)+1)%len(tenants)
            tenants=tenants[start:]+tenants[:start]
        # Bounded round-robin repair + alerts + sweep reserves time for queued jobs across large tenant sets.
        repair_deadline=min(deadline,time.monotonic()+5)
        for tenant in tenants:
            if time.monotonic()>=repair_deadline:break
            worker.repair(tenant)
            next_cursor=tenant
        alert_deadline=min(deadline,time.monotonic()+5)
        for tenant in tenants:
            if time.monotonic()>=alert_deadline:break
            worker.process_sensor_alert(tenant)
        maintenance_deadline=min(deadline,time.monotonic()+8)
        for tenant in tenants:
            if time.monotonic()>=maintenance_deadline:break
            worker.sweep(tenant,deadline=maintenance_deadline)
        while time.monotonic()<deadline and attempted<12:
            found=False
            for tenant in tenants:
                if time.monotonic()>=deadline or attempted>=12:break
                job=worker.claim(tenant)
                if job:
                    attempted+=1
                    found=True
                    try:
                        if worker.process(job) is not False:
                            processed+=1
                    except Exception as exc:
                        print(json.dumps({'event':'scheduled_job_error','job_id':str(job['id']),'tenant_id':str(tenant),'error_type':type(exc).__name__}),flush=True)
            if not found:break
    finally:
        with transaction() as c:
            one(c,'UPDATE worker_trigger_state SET lease_token=NULL,lease_until=NULL,scheduled_cursor=%s WHERE singleton AND lease_token=%s RETURNING singleton',(next_cursor,lease))
    return {'processed':processed,'busy':False}


def acquire_lease():
    import uuid
    lease=uuid.uuid4()
    with transaction() as c:
        held=one(c,"UPDATE worker_trigger_state SET lease_token=%s,lease_until=clock_timestamp()+interval '150 seconds' WHERE singleton AND (lease_until IS NULL OR lease_until<=clock_timestamp()) RETURNING singleton",(lease,))
    return lease if held else None
