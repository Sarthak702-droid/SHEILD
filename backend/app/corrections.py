"""Append-only reviewer corrections; original source coordinates remain immutable."""
import uuid
from fastapi import APIRouter,Depends,Request
from pydantic import Field
from .models import Version
from .security import actor,authorized_transaction,require_capability,resource,lock_case,advance,event,command,ident,safe
from .db import rows
router=APIRouter(prefix='/api/v1/cases')

class LocationCorrection(Version):
    longitude:float=Field(ge=-180,le=180)
    latitude:float=Field(ge=-90,le=90)
    accuracy_m:float|None=Field(default=None,ge=0,le=100000)
    reason:str=Field(min_length=1,max_length=2000)

def history(c,report_id,limit=30,include_reason=True):
    columns='id,case_version,ST_X(corrected_location::geometry) AS longitude,ST_Y(corrected_location::geometry) AS latitude,corrected_accuracy_m AS accuracy_m,created_at'
    if include_reason:columns+=',reason'
    return rows(c,'SELECT '+columns+' FROM location_corrections WHERE report_id=%s ORDER BY case_version DESC LIMIT %s',(report_id,limit))

@router.get('/{case_id}/location-corrections')
def corrections(case_id:uuid.UUID,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);require_capability(u,case['site_id'],'case.review')
        records=history(c,case['primary_report_id'])
    return {'data':safe(records)}

@router.post('/{case_id}/location-correction',status_code=201)
def correct_location(case_id:uuid.UUID,body:LocationCorrection,request:Request,u=Depends(actor)):
    with authorized_transaction(u) as c:
        case=resource(c,'cases',case_id);require_capability(u,case['site_id'],'case.review')
        def perform():
            current=lock_case(c,case_id,body.expected_version)
            advance(c,current,current['status'])
            correction_id=ident()
            c.execute('INSERT INTO location_corrections(id,tenant_id,site_id,case_id,report_id,actor_id,case_version,corrected_location,corrected_accuracy_m,reason) VALUES(%s,%s,%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,%s,%s)',(correction_id,u['tenant_id'],current['site_id'],current['id'],current['primary_report_id'],u['id'],current['version'],body.longitude,body.latitude,body.accuracy_m,body.reason))
            event(c,u,current,'location_corrected',{'correction_id':correction_id,**body.model_dump(mode='json')})
            return {'id':correction_id,'case_id':case_id,'case_version':current['version']}
        result=command(c,u,request,body.model_dump(mode='json'),perform)
    return {'data':safe(result)}
