"""Explicit Google-to-actor federation for the local demo; no role inference."""
import hashlib
import os
import secrets
from datetime import datetime,timezone,timedelta

from fastapi import APIRouter,Request,Response
from psycopg.errors import UniqueViolation
from . import supabase_auth
from .db import transaction,one
from .security import check_origin,fail,ident,LOCAL

router=APIRouter(prefix='/api/v1')

@router.post('/session/google')
def exchange_google_session(request:Request,response:Response):
    if not supabase_auth.LOCAL_GOOGLE_ENABLED:fail(404,'Local Google sign-in is not enabled.')
    check_origin(request)
    configured_email=os.environ.get('SHIELD_LOCAL_GOOGLE_EMAIL','').strip().lower()
    configured_actor=os.environ.get('SHIELD_LOCAL_GOOGLE_ACTOR','').strip()
    if not configured_email or not configured_actor:fail(503,'Ask the demo owner to configure the Google account link.')
    header=request.headers.get('authorization','')
    identity=supabase_auth.verified_identity(header[7:] if header.startswith('Bearer ') else '')
    if not identity.get('google_verified') or not secrets.compare_digest(identity['email'],configured_email):
        fail(403,'This verified Google account is not linked to the local demo. Ask your coordinator.')
    if identity.get('mfa_enrolled') and identity.get('aal')!='aal2':fail(403,'Verify your configured authenticator before using the local demo.')
    token=secrets.token_urlsafe(32);csrf=secrets.token_urlsafe(32)
    # A local session cannot outlive the verified provider access token (one-hour cap).
    now=datetime.now(timezone.utc);expiry=min(now+timedelta(hours=1),datetime.fromtimestamp(identity['expires'],timezone.utc))
    try:
        with transaction() as c:
            u=one(c,'SELECT * FROM bind_local_google_actor(%s,%s)',(configured_actor,identity['user_id']))
            if not u:fail(403,'Local account is inactive or linked to another identity. Ask the demo owner.')
            c.execute("SELECT set_config('app.tenant_id',%s,true)",(str(u['tenant_id']),))
            if not one(c,'SELECT lock_actor_scope(%s) AS active',(u['id'],))['active']:fail(403,'Local account is inactive.')
            if not one(c,"SELECT 1 FROM memberships m JOIN sites s ON s.id=m.site_id WHERE m.user_id=%s AND m.active AND s.active AND m.role='reviewer'",(u['id'],)):
                fail(403,'The linked local account has no active reviewer membership.')
            c.execute('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(%s,%s,%s,%s)',(hashlib.sha256(token.encode()).hexdigest(),u['id'],csrf,expiry))
            c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,\'local_google_signin\',%s,%s)',(ident(),u['tenant_id'],u['id'],u['id'],request.state.request_id))
    except UniqueViolation:fail(403,'This Google identity is already linked to a local account. Ask your coordinator.')
    response.set_cookie('shield_session',token,httponly=True,secure=not LOCAL,samesite='strict',max_age=max(0,int((expiry-now).total_seconds())),path='/')
    return {'data':{'id':str(u['id']),'csrf_token':csrf}}
