from .security import authorized_transaction
"""Immutable proposals + explicit site-owner publication; revision 1 is M0 policy."""
from copy import deepcopy
from datetime import datetime,timezone,timedelta
from uuid import UUID
from fastapi import APIRouter,Depends,Request
from psycopg.types.json import Jsonb
from pydantic import Field
from typing import Literal
from .db import transaction,one,rows
from .models import ConfigurationProposal,ConfigurationPublish,FeatureFlags,Explain
from .security import actor,require_capability,fail,command,ident,safe

FLAGS = tuple(FeatureFlags.model_fields)

DEFAULT={
    'categories':[
        {'code':'dust_event','label':'Suspected dust event'},
        {'code':'road_condition','label':'Road condition'},
        {'code':'other','label':'Other observation'}
    ],
    'action_types':[
        {'code':'road_cleaning_recorded','label':'Road cleaning recorded'},
        {'code':'suppression_activity_recorded','label':'Suppression activity recorded'},
        {'code':'monitoring_requested','label':'Monitoring requested'},
        {'code':'referral_recorded','label':'Referral recorded'}
    ],
    'inspection_due_hours':24,
    'mitigation_due_hours':48,
    'response_contact':'',
    'features':{flag:False for flag in FLAGS}
}
router=APIRouter(prefix='/api/v1/sites')

def configuration(c,site,version=None):
    if version is None:
        published=one(c,'SELECT max(version) AS version FROM site_config_publications WHERE site_id=%s',(site,))
        version=published['version'] or 1
    if version==1:return {'version':1,'configuration':deepcopy(DEFAULT)}
    found=one(c,'SELECT v.version,v.configuration FROM site_config_versions v JOIN site_config_publications p USING(site_id,version) WHERE v.site_id=%s AND v.version=%s',(site,version))
    if not found:fail(422,'Configuration revision is not published for this site. Refresh configuration; your draft is retained.')
    return found

def validate_choice(c,site,kind,value,version=None):
    # None resolves the latest published revision, never the built-in revision 1.
    cfg=configuration(c,site,version)
    if value not in {x['code'] for x in cfg['configuration'][kind]}:fail(422,'This choice is not approved in the saved site configuration revision.')
    return cfg['version']

def audit(c,u,site,action,resource):
    c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],u['id'],action,resource,u['request'].state.request_id))

def lock_and_check(c,u,site,capability):
    require_capability(u,site,capability)
    c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('config:'+str(site),))
    if capability=='settings.approve':
        found=one(c,'SELECT 1 FROM site_config_owners o JOIN sites s ON s.id=o.site_id JOIN memberships m ON m.site_id=o.site_id AND m.user_id=o.user_id AND m.active WHERE o.site_id=%s AND o.user_id=%s AND o.active AND s.active',(site,u['id']))
    else:found=one(c,"SELECT 1 FROM memberships m JOIN sites s ON s.id=m.site_id WHERE m.site_id=%s AND m.user_id=%s AND m.role='tenant_admin' AND m.active AND s.active",(site,u['id']))
    if not found:fail(403,'Configuration permission was revoked. Refresh your session.')

@router.get('/{site_id}/configuration')
def get_configuration(site_id:UUID,request:Request,u=Depends(actor)):
    require_capability(u,site_id,'settings.read')
    with authorized_transaction(u) as c:
        if not one(c,'SELECT 1 FROM sites s JOIN memberships m ON m.site_id=s.id WHERE s.id=%s AND s.active AND m.user_id=%s AND m.active',(site_id,u['id'])):fail(403,'Site access is no longer active. Refresh your session.')
        current=configuration(c,site_id)
        proposals=rows(c,"SELECT v.version,v.base_version,v.configuration,v.actor_id,v.reason,v.created_at,CASE WHEN p.version IS NOT NULL THEN 'published' WHEN d.decision IS NOT NULL THEN d.decision WHEN v.base_version<>%s THEN 'superseded' ELSE 'pending' END AS status FROM site_config_versions v LEFT JOIN site_config_publications p USING(site_id,version) LEFT JOIN site_config_decisions d USING(site_id,version) WHERE v.site_id=%s ORDER BY v.version DESC LIMIT 30",(current['version'],site_id))
        owners=rows(c,'SELECT o.user_id,o.active,o.version,x.display_name FROM site_config_owners o JOIN users x ON x.id=o.user_id WHERE o.site_id=%s ORDER BY x.display_name,o.user_id',(site_id,))
        publications=rows(c,'SELECT version,prior_version,actor_id,reason,published_at FROM site_config_publications WHERE site_id=%s ORDER BY version DESC LIMIT 30',(site_id,))
    return {'data':safe({**current,'proposals':proposals,'publications':publications,'owners':owners}),'request_id':request.state.request_id}

@router.post('/{site_id}/configuration/proposals')
def propose(site_id:UUID,body:ConfigurationProposal,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        lock_and_check(c,u,site_id,'settings.write')
        def perform():
            current=configuration(c,site_id)
            if body.expected_version!=current['version']:fail(409,'Published configuration changed. Refresh and review before proposing again.')
            version=one(c,'SELECT GREATEST(COALESCE(max(version),1)+1,2) AS version FROM site_config_versions WHERE site_id=%s',(site_id,))['version']
            c.execute('INSERT INTO site_config_versions(tenant_id,site_id,version,base_version,configuration,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(u['tenant_id'],site_id,version,current['version'],Jsonb(body.configuration.model_dump()),u['id'],body.reason))
            audit(c,u,site_id,'configuration_proposed',site_id)
            return {'version':version,'base_version':current['version'],'status':'awaiting_owner_approval'}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':safe(result),'request_id':request.state.request_id}

@router.post('/{site_id}/configuration/{version}/publish')
def publish(site_id:UUID,version:int,body:ConfigurationPublish,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        lock_and_check(c,u,site_id,'settings.approve')
        def perform():
            current=configuration(c,site_id)
            proposal=one(c,'SELECT * FROM site_config_versions WHERE site_id=%s AND version=%s',(site_id,version))
            if not proposal:fail(404,'Configuration proposal is not available.')
            if str(proposal['actor_id'])==str(u['id']):fail(403,'A different configuration owner must approve your proposal.')
            if one(c,'SELECT 1 FROM site_config_decisions WHERE site_id=%s AND version=%s',(site_id,version)):fail(409,'This proposal was rejected or withdrawn.')
            if body.expected_version!=current['version'] or proposal['base_version']!=current['version']:fail(409,'Configuration changed. Create a fresh proposal from the current revision.')
            c.execute('INSERT INTO site_config_publications(tenant_id,site_id,version,prior_version,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s)',(u['tenant_id'],site_id,version,current['version'],u['id'],body.reason))
            audit(c,u,site_id,'configuration_published',site_id)
            return {'version':version,'status':'published','prior_version':current['version']}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':safe(result),'request_id':request.state.request_id}


class OwnerChange(Explain):
    user_id:UUID
    active:bool
    expected_version:int=Field(ge=0)

@router.post('/{site_id}/configuration/owners')
def change_owner(site_id:UUID,body:OwnerChange,request:Request,u=Depends(actor)):
    with transaction(u['tenant_id']) as c:
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('access:'+str(site_id),))
        lock_and_check(c,u,site_id,'settings.write')
        if str(body.user_id)==str(u['id']):fail(403,'Another site administrator must change your configuration ownership.')
        def perform():
            if body.active and not one(c,'SELECT 1 FROM memberships m JOIN users x ON x.id=m.user_id JOIN sites s ON s.id=m.site_id WHERE m.site_id=%s AND m.user_id=%s AND m.active AND x.active AND s.active',(site_id,body.user_id)):fail(409,'An active account and site membership are required.')
            old=one(c,'SELECT active,version FROM site_config_owners WHERE site_id=%s AND user_id=%s FOR UPDATE',(site_id,body.user_id))
            if body.expected_version!=(old['version'] if old else 0):fail(409,'Ownership changed. Refresh before retrying.')
            if not old and not body.active:fail(409,'There is no owner designation to revoke.')
            if old and old['active'] and not body.active:
                other=one(c,'SELECT 1 FROM site_config_owners o JOIN users x ON x.id=o.user_id JOIN memberships m ON m.user_id=o.user_id AND m.site_id=o.site_id AND m.active WHERE o.site_id=%s AND o.active AND o.user_id<>%s AND x.active LIMIT 1',(site_id,body.user_id))
                if not other:fail(409,'Designate another active configuration owner before revoking the final owner.')
            version=(old['version'] if old else 0)+1
            c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id,active,version) VALUES(%s,%s,%s,%s,%s) ON CONFLICT(site_id,user_id) DO UPDATE SET active=excluded.active,version=excluded.version',(u['tenant_id'],site_id,body.user_id,body.active,version))
            c.execute('INSERT INTO site_config_owner_changes(id,tenant_id,site_id,user_id,actor_id,active,version,reason) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)',(ident(),u['tenant_id'],site_id,body.user_id,u['id'],body.active,version,body.reason))
            audit(c,u,site_id,'configuration_owner_changed',body.user_id)
            return {'user_id':body.user_id,'active':body.active,'version':version}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':safe(result),'request_id':request.state.request_id}

class ProposalDecision(Explain):
    expected_version:int=Field(ge=1)
    decision:Literal['rejected','withdrawn']

@router.post('/{site_id}/configuration/{version}/decision')
def decide_proposal(site_id:UUID,version:int,body:ProposalDecision,request:Request,u=Depends(actor)):
    with transaction(u['tenant_id']) as c:
        lock_and_check(c,u,site_id,'settings.write' if body.decision=='withdrawn' else 'settings.approve')
        def perform():
            current=configuration(c,site_id)
            if current['version']!=body.expected_version:fail(409,'Published configuration changed. Refresh before deciding.')
            proposal=one(c,'SELECT actor_id FROM site_config_versions WHERE site_id=%s AND version=%s',(site_id,version))
            if not proposal:fail(404,'Configuration proposal is not available.')
            own=str(proposal['actor_id'])==str(u['id'])
            if body.decision=='withdrawn' and not own:fail(403,'Only the proposer can withdraw this proposal.')
            if body.decision=='rejected' and own:fail(403,'Withdraw your own proposal instead of reviewing it.')
            if one(c,'SELECT 1 FROM site_config_publications WHERE site_id=%s AND version=%s',(site_id,version)):fail(409,'Published configuration is immutable.')
            if one(c,'SELECT 1 FROM site_config_decisions WHERE site_id=%s AND version=%s',(site_id,version)):fail(409,'This proposal already has a decision.')
            c.execute('INSERT INTO site_config_decisions(tenant_id,site_id,version,actor_id,decision,reason) VALUES(%s,%s,%s,%s,%s,%s)',(u['tenant_id'],site_id,version,u['id'],body.decision,body.reason))
            audit(c,u,site_id,'configuration_'+body.decision,site_id)
            return {'version':version,'status':body.decision}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':safe(result),'request_id':request.state.request_id}
