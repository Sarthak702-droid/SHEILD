"""Standard-library-only client; no Open-Meteo key. SHIELD still requires sign-in."""
import http.cookiejar
import json
import math
import os
import time
import uuid
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPCookieProcessor, Request, build_opener

URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=22.0225&longitude=85.4251&current=pm10,pm2_5'
# Illustrative road points, not verified sensor installations or surveyed road segments.
ROADS = [('joda-1',22.0225,85.4251,0), ('joda-2',22.0180,85.4190,4),
         ('barbil-1',22.1010,85.3780,-2), ('barbil-2',22.1120,85.3910,8)]


class Feed:
    def __init__(self):
        self.base = os.environ.get('SHIELD_URL','http://127.0.0.1:4180').rstrip('/')
        parsed = urlsplit(self.base)
        if parsed.scheme != 'https' and not (parsed.scheme == 'http' and parsed.hostname in ('localhost','127.0.0.1','::1')):
            raise SystemExit('Use HTTPS for SHIELD, or HTTP on loopback only.')
        self.site = str(uuid.UUID(os.environ['SHIELD_SITE_ID']))
        self.client = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.public = build_opener()  # SHIELD credentials never go to Open-Meteo.
        self.headers = {'Origin':self.base,'Content-Type':'application/json'}
        if os.environ.get('SHIELD_ACCESS_TOKEN'):
            self.headers['Authorization'] = 'Bearer '+os.environ['SHIELD_ACCESS_TOKEN']
        else:
            self.request('/api/v1/session/login',{'identifier':os.environ['SHIELD_IDENTIFIER'],'password':os.environ['SHIELD_PASSWORD']})
        self.headers['X-CSRF-Token'] = self.request('/api/v1/session')['data']['csrf_token']

    def request(self, path, payload=None, key=None):
        headers = {**self.headers, **({'Idempotency-Key':key} if key else {})}
        request = Request(self.base+path,data=json.dumps(payload).encode() if payload is not None else None,headers=headers)
        try:
            with self.client.open(request, timeout=25) as response:
                return json.load(response)
        except HTTPError as error:
            raise RuntimeError(f'SHIELD returned HTTP {error.code}; check sign-in, site permissions and backend logs.') from None

    def cycle(self, spike=False):
        try:
            with self.public.open(URL, timeout=25) as response:
                current = json.load(response)['current']
            source = datetime.fromisoformat(current['time']).replace(tzinfo=timezone.utc)
            if not 0 <= (datetime.now(timezone.utc)-source).total_seconds() <= 6*3600:
                raise ValueError('Open-Meteo source is stale or in the future')
            pm10, pm25 = float(current['pm10']), float(current['pm2_5'])
            if not all(math.isfinite(v) and 0 <= v <= 9000 for v in (pm10,pm25)):
                raise ValueError('Invalid PM values')
            now = datetime.now(timezone.utc).isoformat()
            for road, lat, lon, offset in ROADS:
                payload = dict(site_id=self.site,road_id=road,latitude=lat,longitude=lon,
                    pm10=max(0,pm10+offset)+(250 if spike and road=='joda-1' else 0),pm2_5=max(0,pm25+offset),
                    sampled_at=now,source_time=source.isoformat(),source='open-meteo-cams-virtual',simulated_spike=spike and road=='joda-1')
                key = str(uuid.uuid4())
                for attempt in range(3):
                    try:
                        result = self.request('/api/v1/ingest/telemetry/virtual',payload,key)['data']
                        break
                    except (URLError, TimeoutError):
                        if attempt == 2: raise
                        time.sleep(1)
                print(json.dumps({**payload,**result}),flush=True)
        except (URLError, TimeoutError, ValueError, KeyError, TypeError, RuntimeError) as error:
            raise SystemExit(f'Feed stopped: {error}. No replacement readings fabricated.') from None
