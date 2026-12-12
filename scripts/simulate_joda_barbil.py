"""Live regional CAMS estimates + explicitly virtual Joda/Barbil sensor variation."""
import argparse
import fcntl
import json
import math
import os
import random
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

URL='https://air-quality-api.open-meteo.com/v1/air-quality?'+urlencode({
    'latitude':'22.0225,22.116','longitude':'85.4251,85.383','current':'pm10,pm2_5'})


def json_request(url,payload=None,key=None):
    headers={'Content-Type':'application/json'}
    if key:headers['X-Device-Key']=key
    request=Request(url,data=json.dumps(payload).encode() if payload is not None else None,headers=headers)
    with urlopen(request,timeout=20) as response:return json.load(response)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--spike',action='store_true',help='Add 250 PM10 to Joda for the first sample only')
    parser.add_argument('--clog',action='store_true',help='Hold Joda PM10 identical for five samples, then recover')
    parser.add_argument('--once',action='store_true')
    parser.add_argument('--interval',type=float,default=15)
    parser.add_argument('--config',default='.runtime/joda-barbil-devices.json')
    args=parser.parse_args()
    if args.interval<10:parser.error('Minimum interval is ten seconds')
    if args.clog and args.once:parser.error('--clog needs five cycles; omit --once')
    config=json.loads(Path(args.config).read_text())
    config_path=Path(args.config).resolve()
    control=config_path.with_suffix('.control.json')
    lock=config_path.with_suffix('.lock').open('a+')
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        if args.spike or args.clog:
            lock.seek(0);target=int(lock.read().strip())
            pending=control.with_suffix('.tmp')
            pending.write_text(json.dumps({'pid':target,'at':time.time(),'spike':args.spike,'clog':args.clog}))
            pending.replace(control)
            print('Stage trigger queued for the running feed; watch the next 15-second cycle.')
            return
        raise SystemExit('This feed is already running. Use --spike or --clog to trigger it.')
    lock.seek(0);lock.truncate();lock.write(str(os.getpid()));lock.flush()
    base=config.get('url',os.environ.get('SHIELD_URL','http://127.0.0.1:4180')).rstrip('/')
    endpoint=urlsplit(base)
    if endpoint.scheme!='https' and not (endpoint.scheme=='http' and endpoint.hostname in ('localhost','127.0.0.1','::1')):
        raise SystemExit('Use HTTPS or loopback HTTP for device keys.')
    frozen=None;sequence=0;previous={}
    while True:
        try:
            if control.exists():
                trigger=json.loads(control.read_text());control.unlink(missing_ok=True)
                if trigger.get('pid')==os.getpid() and time.time()-trigger.get('at',0)<60:
                    args.spike=trigger['spike'];args.clog=trigger['clog'];sequence=0;frozen=None
            # Re-fetch every cycle as requested; source timestamps reveal actual model cadence.
            values=json_request(URL)
            if not isinstance(values,list) or len(values)!=2:raise ValueError('Expected two Open-Meteo locations')
            for index,device in enumerate(config['devices']):
                current=values[index]['current'];source=datetime.fromisoformat(current['time']).replace(tzinfo=timezone.utc)
                if not 0<=(datetime.now(timezone.utc)-source).total_seconds()<=21600:raise ValueError('Stale model baseline')
                pm10,pm25=float(current['pm10']),float(current['pm2_5'])
                if not all(math.isfinite(v) and 0<=v<9000 for v in (pm10,pm25)):raise ValueError('Invalid PM data')
                # Explicit simulation prevents the model's coarse cadence being presented as sensor fouling.
                pm10=round(max(0,pm10+random.uniform(-2,2)),2)
                if pm10==previous.get(device['device_id']):pm10=round(pm10+0.01,2)
                simulated=None
                if index==0 and args.spike and sequence==0:pm10=round(max(300,pm10+250),2);simulated='spike'
                if index==0 and args.clog and sequence<5:
                    if frozen is None:frozen=pm10
                    pm10=frozen;simulated='clog'
                previous[device['device_id']]=pm10
                payload=dict(id=str(uuid.uuid4()),site_id=config['site_id'],device_id=device['device_id'],
                    latitude=device['latitude'],longitude=device['longitude'],pm10=pm10,pm25=round(max(0,pm25+random.uniform(-1,1)),2),
                    recorded_at=datetime.now(timezone.utc).isoformat(),source_time=source.isoformat(),simulated_event=simulated)
                for attempt in range(3):
                    try:result=json_request(base+'/api/v1/ingest/telemetry',payload,device['device_key']);break
                    except HTTPError as error:
                        if error.code!=429 or attempt==2:raise
                        time.sleep(10)
                        payload['id']=str(uuid.uuid4());payload['recorded_at']=datetime.now(timezone.utc).isoformat()
                    except (URLError,TimeoutError):
                        if attempt==2:raise
                        time.sleep(1)
                print(json.dumps({'sensor':device['name'],'source_time':source.isoformat(),'pm10':pm10,'virtual':True,**result['data']}),flush=True)
            sequence+=1
            if args.once:return
            time.sleep(args.interval)
        except HTTPError as error:raise SystemExit(f'Backend/API HTTP {error.code}. Check device enrollment, clock and site scope; secrets not logged.') from None
        except (URLError,TimeoutError,ValueError,KeyError,TypeError) as error:
            raise SystemExit(f'Feed stopped ({type(error).__name__}); no fallback values fabricated.') from None

if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass
