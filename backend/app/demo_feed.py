"""Opt-in hosted demo polling. Keeps source estimates distinct from simulated devices."""
import json
import math
import os
import random
import uuid
from datetime import datetime,timezone,timedelta
import httpx
from fastapi import BackgroundTasks,Request
from .db import transaction,one
from .telemetry import SensorReading,ingest_device


def poll_hosted_demo():
    private=os.environ.get('SHIELD_HOSTED_SENSOR_DEMO_JSON','')
    if not private:return 0
    config=json.loads(private)
    response=httpx.get('https://air-quality-api.open-meteo.com/v1/air-quality',params={
        'latitude':'22.0225,22.116','longitude':'85.4251,85.383','current':'pm10,pm2_5'},timeout=8)
    response.raise_for_status();values=response.json();count=0
    if not isinstance(values,list) or len(values)!=2:raise ValueError('Expected two regional model locations')
    for index,device in enumerate(config['devices']):
        current=values[index]['current'];source=datetime.fromisoformat(current['time']).replace(tzinfo=timezone.utc)
        now=datetime.now(timezone.utc)
        if not now-timedelta(hours=6)<=source<=now:raise ValueError('Model source is stale')
        pm10,pm25=float(current['pm10']),float(current['pm2_5'])
        if not all(math.isfinite(v) and 0<=v<9000 for v in (pm10,pm25)):raise ValueError('Invalid PM estimates')
        # A live CLI stage feed takes precedence; cron never interrupts its five-sample clog sequence.
        with transaction(config['tenant_id']) as c:
            last=one(c,'SELECT pm10,received_at FROM sensor_readings WHERE device_id=%s ORDER BY recorded_at DESC LIMIT 1',(device['device_id'],))
        if last and now-last['received_at']<timedelta(seconds=30):continue
        simulated=round(max(0,pm10+random.uniform(-2,2)),2)
        if last and simulated==last['pm10']:simulated=round(simulated+0.01,2)
        body=SensorReading(id=uuid.uuid4(),site_id=config['site_id'],device_id=device['device_id'],
            latitude=device['latitude'],longitude=device['longitude'],pm10=simulated,pm25=round(max(0,pm25+random.uniform(-1,1)),2),recorded_at=now,source_time=source)
        request=Request({'type':'http','method':'POST','scheme':'https','server':('shield-field-evidence.vercel.app',443),
            'path':'/api/v1/ingest/telemetry','headers':[(b'x-device-key',device['device_key'].encode())],'query_string':b''})
        request.state.request_id=str(uuid.uuid4())
        ingest_device(body,request,BackgroundTasks());count+=1
    return count
