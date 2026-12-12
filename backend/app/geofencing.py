"""Site geofence boundaries, sensitive-place registry and spatial evaluation via PostGIS.

Boundary changes and removal of verified places are dual-controlled: a tenant
administrator proposes, and a different active configuration owner approves.
Places are always created unverified; a configuration owner other than the
creator records verification separately.
"""
import atexit
import ipaddress
import json
import math
import os
import re
import socket
import threading
import time
import uuid
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import Field, field_validator, model_validator

from .db import one, rows
from .models import Explain
from .security import actor, authorized_transaction, command, command_replay, fail, ident, permits, require_capability, safe

router = APIRouter(prefix='/api/v1')

MAX_GEOJSON_VERTICES = 5000
DEMO_CORRIDOR_POLYGON = {
    'type': 'MultiPolygon',
    'coordinates': [
        [
            [
                [85.365, 22.090],
                [85.395, 22.090],
                [85.395, 22.110],
                [85.365, 22.110],
                [85.365, 22.090],
            ]
        ]
    ],
}
DEMO_SENSITIVE_PLACES = [
    ('Synthetic Joda Corridor School', 'school', 85.3812, 22.1014),
    ('Synthetic Barbil Health Sub-Centre', 'clinic', 85.3745, 22.0968),
    ('Synthetic Kundrupani Settlement', 'settlement', 85.3885, 22.1055),
]

# OpenStreetMap Overpass importer limits (#35).
OVERPASS_DEFAULT_URL = 'https://overpass-api.de/api/interpreter'
OVERPASS_MAX_BYTES = 1024 * 1024
OVERPASS_TIMEOUT_SECONDS = 12
OVERPASS_MAX_ELEMENTS = 25
OSM_IMPORT_COOLDOWN_SECONDS = 60
OSM_BBOX_PAD = 0.015
OVERPASS_CLIENT = httpx.Client(
    timeout=httpx.Timeout(OVERPASS_TIMEOUT_SECONDS, connect=5),
    follow_redirects=False,
    trust_env=False,  # no environment proxies: connect directly to the validated host
    limits=httpx.Limits(max_connections=4, max_keepalive_connections=2),
)
_DEFAULT_OVERPASS_CLIENT = OVERPASS_CLIENT
atexit.register(_DEFAULT_OVERPASS_CLIENT.close)
# Each fetch (DNS + HTTP) runs on its own daemon thread so the API worker is
# released at the total deadline even if getaddrinfo or the upstream stalls;
# httpx timeouts are per-operation and DNS is not covered by them. A stalled
# fetch never blocks a later one, and the number still running is capped.
OVERPASS_MAX_IN_FLIGHT = 4
_overpass_in_flight = threading.BoundedSemaphore(OVERPASS_MAX_IN_FLIGHT)
_INTERNAL_SUFFIXES = ('.localhost', '.local', '.localdomain', '.internal', '.intranet', '.lan', '.home.arpa')
_LOOPBACK_NAMES = {'localhost', '127.0.0.1', '::1'}
_TLD = re.compile(r'^[a-z][a-z0-9-]*$')


class OverpassUnavailable(Exception):
    """Upstream refused, redirected, timed out, or returned an unusable body."""


def _internal_host(host: str) -> bool:
    if host == 'localhost' or host.endswith(_INTERNAL_SUFFIXES):
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        # Not an IP literal: require an alphabetic TLD so numeric shorthands
        # such as 2130706433 or 0x7f.1 (which resolvers expand to loopback) fail.
        return not _TLD.match(host.rsplit('.', 1)[-1])
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    return not address.is_global or address.is_multicast


def overpass_endpoint(raw: str | None = None) -> str:
    """Validated Overpass URL: HTTPS, public host, no credentials/query/fragment.

    Plain-HTTP loopback endpoints are accepted only in explicit local test mode
    (SHIELD_LOCAL_DEMO=1 outside production) so a local fixture can be used.
    """
    value = os.environ.get('SHIELD_OVERPASS_URL', OVERPASS_DEFAULT_URL) if raw is None else raw
    error = 'SHIELD_OVERPASS_URL must be a public HTTPS URL without credentials, query or fragment.'
    if not value or value != value.strip() or any(ch.isspace() or ord(ch) < 32 for ch in value):
        raise RuntimeError(error)
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError:
        raise RuntimeError(error) from None
    host = (parsed.hostname or '').rstrip('.').lower()
    if not host or '@' in parsed.netloc or parsed.query or parsed.fragment or value.endswith(('?', '#')):
        raise RuntimeError(error)
    local_test = os.environ.get('SHIELD_LOCAL_DEMO') == '1' and os.environ.get('SHIELD_DEPLOYMENT_ENV') != 'production'
    if local_test and host in _LOOPBACK_NAMES and parsed.scheme in ('http', 'https'):
        return urlunsplit((parsed.scheme, parsed.netloc, parsed.path or '/', '', ''))
    if parsed.scheme != 'https' or port not in (None, 443) or _internal_host(host):
        raise RuntimeError(error)
    return urlunsplit(('https', parsed.netloc, parsed.path or '/', '', ''))


def _resolve_addresses(host: str, port: int) -> list[str]:
    return [info[4][0] for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]


def _check_resolved_host(url: str) -> None:
    """Reject a public-looking hostname that resolves to an internal address.

    This narrows DNS-based SSRF; it is not a substitute for network egress
    controls because resolution can change between this check and connect.
    """
    parsed = urlsplit(url)
    host = (parsed.hostname or '').rstrip('.').lower()
    if host in _LOOPBACK_NAMES:  # Only reachable here in explicit local test mode.
        return
    try:
        addresses = _resolve_addresses(host, parsed.port or 443)
    except (OSError, UnicodeError):
        raise OverpassUnavailable('dns') from None
    if not addresses or any(_internal_host(address.split('%', 1)[0]) for address in addresses):
        raise OverpassUnavailable('internal address')


overpass_endpoint()  # Fail fast on a misconfigured deployment, like supabase_auth.validate_configuration().


def _reject_json_constant(name):
    raise ValueError('Non-finite JSON number: ' + name)


def fetch_overpass(query: str) -> dict:
    """POST an Overpass query with a total deadline (see _fetch_overpass)."""
    if not _overpass_in_flight.acquire(blocking=False):
        raise OverpassUnavailable('busy')
    outcome: dict = {}

    def run():
        try:
            outcome['payload'] = _fetch_overpass(query, time.monotonic() + OVERPASS_TIMEOUT_SECONDS)
        except Exception as error:  # surfaced to the caller below
            outcome['error'] = error
        finally:
            _overpass_in_flight.release()

    worker = threading.Thread(target=run, name='overpass-fetch', daemon=True)
    try:
        worker.start()
    except RuntimeError:
        _overpass_in_flight.release()
        raise OverpassUnavailable('thread') from None
    worker.join(OVERPASS_TIMEOUT_SECONDS + 1)
    if worker.is_alive() or 'payload' not in outcome:
        error = outcome.get('error')
        raise error if isinstance(error, OverpassUnavailable) else OverpassUnavailable('deadline or failure')
    return outcome['payload']


def _fetch_overpass(query: str, deadline: float) -> dict:
    """No redirects, identity encoding only, and a byte cap before JSON parsing."""
    try:
        url = overpass_endpoint()
    except RuntimeError:
        raise OverpassUnavailable('misconfigured') from None
    _check_resolved_host(url)
    if time.monotonic() > deadline:
        raise OverpassUnavailable('deadline')
    body = bytearray()
    dedicated = OVERPASS_CLIENT is _DEFAULT_OVERPASS_CLIENT
    remaining = max(0.05, deadline - time.monotonic())
    client = (
        httpx.Client(
            timeout=httpx.Timeout(remaining, connect=min(5.0, remaining)),
            follow_redirects=False,
            trust_env=False,
            limits=httpx.Limits(max_connections=1, max_keepalive_connections=0),
        )
        if dedicated
        else OVERPASS_CLIENT
    )
    active_response: list[httpx.Response] = []

    def abort_fetch():
        for resp in active_response:
            try:
                resp.close()
            except Exception:
                pass
        if dedicated:
            try:
                client.close()
            except Exception:
                pass

    watchdog = threading.Timer(remaining, abort_fetch)
    watchdog.daemon = True
    watchdog.start()
    try:
        with client.stream(
            'POST',
            url,
            data={'data': query},
            headers={'User-Agent': 'SHIELD-Geofence-Importer/0.1', 'Accept': 'application/json', 'Accept-Encoding': 'identity'},
        ) as response:
            active_response.append(response)
            if response.status_code != 200:
                raise OverpassUnavailable(f'status {response.status_code}')
            # Compressed bodies would be expanded before the byte cap applies.
            if response.headers.get('content-encoding', 'identity').strip().lower() not in ('', 'identity'):
                raise OverpassUnavailable('encoded body')
            declared = response.headers.get('content-length', '')
            if declared.isdigit() and int(declared) > OVERPASS_MAX_BYTES:
                raise OverpassUnavailable('too large')
            for chunk in response.iter_bytes():  # identity-only, so these are wire bytes
                body.extend(chunk)
                if len(body) > OVERPASS_MAX_BYTES:
                    raise OverpassUnavailable('too large')
                if time.monotonic() > deadline:
                    raise OverpassUnavailable('deadline')
    except (httpx.HTTPError, httpx.StreamError, OSError, RuntimeError):
        raise OverpassUnavailable('transport') from None
    finally:
        watchdog.cancel()
        if dedicated:
            try:
                client.close()
            except Exception:
                pass
    try:
        payload = json.loads(bytes(body).decode('utf-8'), parse_constant=_reject_json_constant)
    except (UnicodeDecodeError, ValueError, RecursionError):
        raise OverpassUnavailable('invalid json') from None
    if not isinstance(payload, dict) or not isinstance(payload.get('elements'), list):
        raise OverpassUnavailable('unexpected shape')
    # Overpass reports query timeouts/memory exhaustion as HTTP 200 with a remark.
    remark = payload.get('remark')
    if isinstance(remark, str) and 'error' in remark.lower():
        raise OverpassUnavailable('runtime error')
    return payload


def _finite_number(value) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:  # integers too large for a float
        return False


def osm_place(element, bounds: tuple[float, float, float, float]):
    """Return (osm_type, osm_id, kind, name, lon, lat) for a usable element, else None."""
    if not isinstance(element, dict):
        return None
    osm_type, osm_id = element.get('type'), element.get('id')
    if osm_type not in ('node', 'way', 'relation') or isinstance(osm_id, bool) or not isinstance(osm_id, int) or osm_id <= 0:
        return None
    center = element.get('center') if isinstance(element.get('center'), dict) else {}
    lat = element.get('lat') if element.get('lat') is not None else center.get('lat')
    lon = element.get('lon') if element.get('lon') is not None else center.get('lon')
    if not (_finite_number(lat) and _finite_number(lon)):
        return None
    lat, lon = float(lat), float(lon)
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    south, west, north, east = bounds
    if not (south <= lat <= north and west <= lon <= east):
        return None
    tags = element.get('tags') if isinstance(element.get('tags'), dict) else {}
    amenity = tags.get('amenity')
    kind = amenity if amenity in ('school', 'clinic', 'hospital') else 'other'
    raw_name = tags.get('name') if isinstance(tags.get('name'), str) else ''
    name = (''.join(ch for ch in raw_name if ch.isprintable()).strip() or f'OSM {kind} #{osm_id}')[:200]
    return osm_type, osm_id, kind, name, lon, lat


def _validate_ring(ring, counter):
    if not isinstance(ring, list) or len(ring) < 4:
        raise ValueError('Each polygon ring must have at least 4 coordinates.')
    for pt in ring:
        counter[0] += 1
        if counter[0] > MAX_GEOJSON_VERTICES:
            raise ValueError(f'Boundary exceeds maximum of {MAX_GEOJSON_VERTICES} vertices.')
        if not isinstance(pt, (list, tuple)) or len(pt) < 2:
            raise ValueError('Coordinates must be [longitude, latitude] pairs.')
        lon, lat = pt[0], pt[1]
        if (
            isinstance(lon, bool)
            or isinstance(lat, bool)
            or not isinstance(lon, (int, float))
            or not isinstance(lat, (int, float))
            or not (math.isfinite(lon) and math.isfinite(lat))
        ):
            raise ValueError('Coordinates must be numeric.')
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError('Coordinates out of WGS84 bounds.')
    if ring[0][:2] != ring[-1][:2]:
        raise ValueError('Polygon rings must be closed (first and last coordinate match).')


def normalize_multipolygon(raw: dict | None) -> dict | None:
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ValueError('Boundary must be a GeoJSON object.')
    geom = raw.get('geometry') if raw.get('type') == 'Feature' else raw
    if not isinstance(geom, dict):
        raise ValueError('GeoJSON Feature must contain a geometry object.')
    gtype = geom.get('type')
    coords = geom.get('coordinates')
    counter = [0]
    if gtype == 'Polygon':
        if not isinstance(coords, list) or not coords:
            raise ValueError('Polygon must contain at least one ring.')
        for ring in coords:
            _validate_ring(ring, counter)
        return {'type': 'MultiPolygon', 'coordinates': [coords]}
    if gtype == 'MultiPolygon':
        if not isinstance(coords, list) or not coords:
            raise ValueError('MultiPolygon must contain at least one polygon.')
        for poly in coords:
            if not isinstance(poly, list) or not poly:
                raise ValueError('Each polygon in MultiPolygon must have at least one ring.')
            for ring in poly:
                _validate_ring(ring, counter)
        return {'type': 'MultiPolygon', 'coordinates': coords}
    raise ValueError('Boundary geometry type must be Polygon, MultiPolygon, or Feature.')


class GeofenceProposalCreate(Explain):
    action: Literal['set_boundary', 'remove_place']
    # The boundary revision the proposer edited (null when no boundary was ever set).
    expected_boundary_updated_at: datetime | None = None
    boundary_geojson: dict | None = None
    buffer_m: int | None = Field(default=None, ge=0, le=50000)
    boundary_source: str = Field(default='', max_length=500)
    place_id: uuid.UUID | None = None

    @field_validator('boundary_geojson')
    @classmethod
    def check_geojson(cls, value):
        return normalize_multipolygon(value)

    @model_validator(mode='after')
    def check_action_fields(self):
        if self.action == 'set_boundary':
            if self.place_id is not None:
                raise ValueError('A boundary proposal cannot name a sensitive place.')
            if 'expected_boundary_updated_at' not in self.model_fields_set:
                raise ValueError('Include the boundary revision you edited (expected_boundary_updated_at).')
            if 'boundary_geojson' not in self.model_fields_set:
                raise ValueError('Send boundary_geojson explicitly: a polygon, or null to clear the boundary.')
            if self.buffer_m is None:
                self.buffer_m = 500
            self.boundary_source = self.boundary_source.strip()
            if self.boundary_geojson is not None and not self.boundary_source:
                raise ValueError('Provide source provenance when saving a site boundary.')
        else:
            if self.place_id is None:
                raise ValueError('Name the sensitive place to remove.')
            if self.boundary_geojson is not None or self.buffer_m is not None or self.boundary_source or self.expected_boundary_updated_at:
                raise ValueError('A removal proposal cannot change the boundary.')
        return self


class GeofenceDecision(Explain):
    decision: Literal['approved', 'rejected', 'withdrawn']


class SensitivePlaceCreate(Explain):
    name: str = Field(min_length=1, max_length=200)
    kind: Literal['school', 'clinic', 'hospital', 'anganwadi', 'settlement', 'water_source', 'other']
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)
    source: str = Field(min_length=1, max_length=500)
    # Retained for older clients; only False is accepted. Verification is a
    # separate action by a different configuration owner (#39).
    verified: bool = False

    @field_validator('name', 'source')
    @classmethod
    def strip_nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError('Value cannot be blank.')
        return value.strip()

    @field_validator('verified')
    @classmethod
    def unverified_on_create(cls, value: bool) -> bool:
        if value:
            raise ValueError('Places are added unverified. A different configuration owner verifies them separately.')
        return value


def site_geofence_summary(c, site_id) -> dict:
    row = one(
        c,
        'SELECT ST_AsGeoJSON(boundary)::jsonb AS boundary_geojson, buffer_m, boundary_source, boundary_updated_at '
        'FROM sites WHERE id=%s',
        (site_id,),
    )
    if not row:
        return {
            'has_boundary': False,
            'boundary_geojson': None,
            'buffer_m': 500,
            'boundary_source': '',
            'boundary_updated_at': None,
        }
    return {
        'has_boundary': row['boundary_geojson'] is not None,
        'boundary_geojson': row['boundary_geojson'],
        'buffer_m': row['buffer_m'],
        'boundary_source': row['boundary_source'] or '',
        'boundary_updated_at': row['boundary_updated_at'],
    }


def evaluate_report_geofence(c, site_id, lon: float | None, lat: float | None) -> dict:
    if lon is None or lat is None:
        return {
            'geofence_status': 'landmark_only',
            'boundary_distance_m': None,
            'nearest_sensitive_id': None,
            'nearest_sensitive_m': None,
        }
    site_eval = one(
        c,
        """
        WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography AS g)
        SELECT
          CASE
            WHEN s.boundary IS NULL THEN 'unconfigured'
            WHEN ST_Covers(s.boundary, pt.g) THEN 'inside_site'
            WHEN ST_DWithin(s.boundary, pt.g, s.buffer_m) THEN 'buffer_zone'
            ELSE 'outside_site'
          END AS geofence_status,
          CASE
            WHEN s.boundary IS NULL THEN NULL
            WHEN ST_Covers(s.boundary, pt.g) THEN 0.0
            ELSE round(ST_Distance(s.boundary, pt.g)::numeric, 1)::float
          END AS boundary_distance_m
        FROM sites s CROSS JOIN pt
        WHERE s.id = %s
        """,
        (lon, lat, site_id),
    )
    nearest = one(
        c,
        """
        WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography AS g)
        SELECT sp.id, round(ST_Distance(sp.location, pt.g)::numeric, 1)::float AS dist_m
        FROM sensitive_places sp CROSS JOIN pt
        WHERE sp.site_id = %s AND ST_DWithin(sp.location, pt.g, 50000)
        ORDER BY ST_Distance(sp.location, pt.g) ASC, sp.id ASC
        LIMIT 1
        """,
        (lon, lat, site_id),
    )
    return {
        'geofence_status': site_eval['geofence_status'] if site_eval else 'unconfigured',
        'boundary_distance_m': site_eval['boundary_distance_m'] if site_eval else None,
        'nearest_sensitive_id': nearest['id'] if nearest else None,
        'nearest_sensitive_m': nearest['dist_m'] if nearest else None,
    }


def nearest_sensitive_for_report(
    c,
    site_id,
    lon: float | None,
    lat: float | None,
    verified_only: bool = False,
) -> dict | None:
    if lon is None or lat is None:
        return None
    verified_clause = ' AND sp.verified' if verified_only else ''
    return one(
        c,
        f"""
        WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography AS g)
        SELECT sp.id, sp.name, sp.kind, sp.source, sp.verified, sp.verified_at,
               round(ST_Distance(sp.location, pt.g)::numeric, 1)::float AS distance_m
        FROM sensitive_places sp CROSS JOIN pt
        WHERE sp.site_id = %s{verified_clause} AND ST_DWithin(sp.location, pt.g, 50000)
        ORDER BY ST_Distance(sp.location, pt.g) ASC, sp.id ASC
        LIMIT 1
        """,
        (lon, lat, site_id),
    )


PLACE_COLUMNS = (
    'id, name, kind, ST_X(location::geometry)::float AS longitude, '
    'ST_Y(location::geometry)::float AS latitude, source, verified, verified_at, verified_by, actor_id, created_at'
)


def list_sensitive_places(c, site_id) -> list[dict]:
    # Separate bounds per state: a large unverified backlog must not hide verified places
    # (whose removal needs a proposal), and unverified places stay first for the verifying owner.
    return [
        place
        for verified in (False, True)
        for place in rows(
            c,
            f'SELECT {PLACE_COLUMNS} FROM sensitive_places WHERE site_id=%s AND verified=%s ORDER BY kind, name, id LIMIT 500',
            (site_id, verified),
        )
    ]


def list_geofence_proposals(c, site_id) -> list[dict]:
    """Every unresolved proposal (bounded by the one-pending-per-target indexes) plus recent history."""
    return rows(
        c,
        """
        WITH shown AS (
          (SELECT id FROM geofence_proposals WHERE site_id = %s AND status = 'pending')
          UNION ALL
          (SELECT id FROM geofence_proposals WHERE site_id = %s AND status <> 'pending' ORDER BY decided_at DESC, id LIMIT 30)
        )
        SELECT p.id, p.action, ST_AsGeoJSON(p.boundary)::jsonb AS boundary_geojson, p.buffer_m, p.boundary_source,
               p.place_id, p.place_name, p.actor_id, p.reason, p.created_at, p.decided_by, p.decided_at, p.decision_reason,
               CASE
                 WHEN p.status <> 'pending' THEN p.status
                 WHEN p.action = 'set_boundary'
                      AND p.base_boundary_updated_at IS DISTINCT FROM s.boundary_updated_at THEN 'superseded'
                 WHEN p.action = 'remove_place'
                      AND NOT EXISTS (SELECT 1 FROM sensitive_places sp WHERE sp.id = p.place_id AND sp.site_id = p.site_id)
                   THEN 'superseded'
                 ELSE 'pending'
               END AS status
        FROM geofence_proposals p JOIN sites s ON s.id = p.site_id JOIN shown ON shown.id = p.id
        ORDER BY p.created_at DESC, p.id
        """,
        (site_id, site_id),
    )


def _geofence_lock(c, site_id, lock_mode: str = 'exclusive'):
    lock_fn = 'pg_advisory_xact_lock' if lock_mode == 'exclusive' else 'pg_advisory_xact_lock_shared'
    c.execute(f'SELECT {lock_fn}(hashtextextended(%s,0))', ('geofence:' + str(site_id),))


def _require_geofence_admin(c, u, site_id, lock_mode: str = 'exclusive'):
    require_capability(u, site_id, 'settings.write')
    _geofence_lock(c, site_id, lock_mode)
    found = one(
        c,
        "SELECT 1 FROM memberships m JOIN sites s ON s.id=m.site_id "
        "WHERE m.site_id=%s AND m.user_id=%s AND m.role='tenant_admin' AND m.active AND s.active",
        (site_id, u['id']),
    )
    if not found:
        fail(403, 'Site administration access was revoked. Refresh your session.')


def _require_geofence_approver(c, u, site_id):
    """Same authority as configuration publication: an active site configuration owner.

    authorized_transaction already holds the exclusive access:<site> lock for
    this route, which owner designation changes also take, so a revocation
    cannot commit between this check and the approval write.
    """
    require_capability(u, site_id, 'settings.approve')
    _geofence_lock(c, site_id)
    found = one(
        c,
        'SELECT 1 FROM site_config_owners o JOIN sites s ON s.id=o.site_id '
        'JOIN memberships m ON m.site_id=o.site_id AND m.user_id=o.user_id AND m.active '
        'WHERE o.site_id=%s AND o.user_id=%s AND o.active AND s.active',
        (site_id, u['id']),
    )
    if not found:
        fail(403, 'Configuration ownership was revoked. Refresh your session.')


def _audit(c, u, request, action, resource_id):
    c.execute(
        'INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id,created_at) '
        'VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp())',
        (ident(), u['tenant_id'], u['id'], action, resource_id, request.state.request_id),
    )


@router.get('/sites/{site_id}/geofence')
def get_geofence(site_id: uuid.UUID, request: Request, u=Depends(actor)):
    if not any(permits(u, site_id, cap) for cap in ('field.sync', 'case.review', 'settings.read')):
        fail(403, 'You do not have access to this site.')
    with authorized_transaction(u) as c:
        summary = site_geofence_summary(c, site_id)
        places = list_sensitive_places(c, site_id) if any(permits(u, site_id, cap) for cap in ('case.review', 'settings.read')) else []
        proposals = list_geofence_proposals(c, site_id) if permits(u, site_id, 'settings.read') else []
    return {'data': safe({**summary, 'sensitive_places': places, 'proposals': proposals}), 'request_id': request.state.request_id}


@router.post('/sites/{site_id}/geofence/proposals', status_code=201)
def propose_geofence_change(site_id: uuid.UUID, body: GeofenceProposalCreate, request: Request, u=Depends(actor)):
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id)

        def perform():
            pid = ident()
            if body.action == 'set_boundary':
                current = one(c, 'SELECT boundary_updated_at FROM sites WHERE id=%s', (site_id,))
                if not current or current['boundary_updated_at'] != body.expected_boundary_updated_at:
                    fail(409, 'The site boundary changed since you loaded it. Refresh and review before proposing.')
                raw = json.dumps(body.boundary_geojson) if body.boundary_geojson is not None else None
                if raw is not None:
                    valid = one(c, 'SELECT ST_IsValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))) AS ok', (raw,))
                    if not valid or not valid['ok']:
                        fail(422, 'Boundary geometry is invalid or self-intersecting.')
                if one(c, "SELECT 1 FROM geofence_proposals WHERE site_id=%s AND action='set_boundary' AND status='pending'", (site_id,)):
                    fail(409, 'A boundary proposal is already awaiting owner approval. Withdraw it before proposing another.')
                c.execute(
                    'INSERT INTO geofence_proposals(id,tenant_id,site_id,action,boundary,buffer_m,boundary_source,'
                    'base_boundary_updated_at,actor_id,reason,created_at) '
                    "SELECT %s,s.tenant_id,s.id,'set_boundary',"
                    'CASE WHEN %s::text IS NULL THEN NULL ELSE ST_Multi(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(%s::text), 4326)))::geography END,'
                    '%s,%s,s.boundary_updated_at,%s,%s,clock_timestamp() FROM sites s WHERE s.id=%s',
                    (pid, raw, raw, body.buffer_m, body.boundary_source, u['id'], body.reason, site_id),
                )
            else:
                place = one(c, 'SELECT id, name, verified FROM sensitive_places WHERE id=%s AND site_id=%s', (body.place_id, site_id))
                if not place:
                    fail(404, 'Sensitive place is not available at this site.')
                if not place['verified']:
                    fail(409, 'Unverified places can be removed directly without owner approval.')
                if one(c, "SELECT 1 FROM geofence_proposals WHERE place_id=%s AND status='pending'", (body.place_id,)):
                    fail(409, 'Removal of this place is already awaiting owner approval.')
                c.execute(
                    'INSERT INTO geofence_proposals(id,tenant_id,site_id,action,place_id,place_name,actor_id,reason,created_at) '
                    "VALUES(%s,%s,%s,'remove_place',%s,%s,%s,%s,clock_timestamp())",
                    (pid, u['tenant_id'], site_id, body.place_id, place['name'], u['id'], body.reason),
                )
            _audit(c, u, request, 'geofence_change_proposed', pid)
            return {'id': pid, 'action': body.action, 'status': 'awaiting_owner_approval'}

        result = command(c, u, request, body.model_dump(mode='json'), perform)
    return {'data': safe(result), 'request_id': request.state.request_id}


def _apply_proposal(c, u, request, site_id, proposal):
    if proposal['action'] == 'set_boundary':
        current = one(c, 'SELECT boundary_updated_at FROM sites WHERE id=%s FOR UPDATE', (site_id,))
        if not current or current['boundary_updated_at'] != proposal['base_boundary_updated_at']:
            fail(409, 'The site boundary changed after this proposal. Reject it and propose again from the current boundary.')
        c.execute(
            'UPDATE sites SET boundary=p.boundary, buffer_m=p.buffer_m, boundary_source=p.boundary_source, '
            'boundary_updated_at=clock_timestamp() FROM geofence_proposals p WHERE p.id=%s AND sites.id=%s',
            (proposal['id'], site_id),
        )
        _audit(c, u, request, 'site_geofence_updated', site_id)
        return
    deleted = one(
        c,
        'DELETE FROM sensitive_places WHERE id=%s AND site_id=%s AND verified RETURNING id',
        (proposal['place_id'], site_id),
    )
    if not deleted:
        fail(409, 'This sensitive place was already removed. Reject the proposal.')
    _audit(c, u, request, 'sensitive_place_deleted', proposal['place_id'])
    _audit(c, u, request, 'site_sensitive_places_changed', site_id)


@router.post('/sites/{site_id}/geofence/proposals/{proposal_id}/decision')
def decide_geofence_change(site_id: uuid.UUID, proposal_id: uuid.UUID, body: GeofenceDecision, request: Request, u=Depends(actor)):
    with authorized_transaction(u) as c:
        if body.decision == 'withdrawn':
            _require_geofence_admin(c, u, site_id)
        else:
            _require_geofence_approver(c, u, site_id)

        def perform():
            proposal = one(c, 'SELECT * FROM geofence_proposals WHERE id=%s AND site_id=%s FOR UPDATE', (proposal_id, site_id))
            if not proposal:
                fail(404, 'Geofence proposal is not available.')
            if proposal['status'] != 'pending':
                fail(409, 'This geofence proposal already has a decision.')
            own = str(proposal['actor_id']) == str(u['id'])
            if body.decision == 'withdrawn' and not own:
                fail(403, 'Only the proposer can withdraw this proposal.')
            if body.decision != 'withdrawn' and own:
                fail(403, 'A different configuration owner must review your geofence proposal.')
            if body.decision == 'approved':
                _apply_proposal(c, u, request, site_id, proposal)
            c.execute(
                'UPDATE geofence_proposals SET status=%s, decided_by=%s, decided_at=clock_timestamp(), decision_reason=%s WHERE id=%s',
                (body.decision, u['id'], body.reason, proposal_id),
            )
            _audit(c, u, request, 'geofence_change_' + body.decision, proposal_id)
            return {'id': proposal_id, 'action': proposal['action'], 'status': body.decision}

        result = command(c, u, request, body.model_dump(mode='json'), perform)
    return {'data': safe(result), 'request_id': request.state.request_id}


@router.post('/sites/{site_id}/sensitive-places', status_code=201)
def add_sensitive_place(site_id: uuid.UUID, body: SensitivePlaceCreate, request: Request, u=Depends(actor)):
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id)

        def perform():
            pid = ident()
            c.execute(
                'INSERT INTO sensitive_places(id,tenant_id,site_id,name,kind,location,source,actor_id,created_at) '
                'VALUES(%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,%s,%s,clock_timestamp())',
                (pid, u['tenant_id'], site_id, body.name, body.kind, body.longitude, body.latitude, body.source, u['id']),
            )
            _audit(c, u, request, 'sensitive_place_added', pid)
            _audit(c, u, request, 'site_sensitive_places_changed', site_id)
            return one(c, f'SELECT {PLACE_COLUMNS} FROM sensitive_places WHERE id=%s', (pid,))

        result = command(c, u, request, body.model_dump(mode='json'), perform)
    return {'data': safe(result), 'request_id': request.state.request_id}


@router.post('/sites/{site_id}/sensitive-places/{place_id}/verify')
def verify_sensitive_place(site_id: uuid.UUID, place_id: uuid.UUID, body: Explain, request: Request, u=Depends(actor)):
    with authorized_transaction(u) as c:
        _require_geofence_approver(c, u, site_id)

        def perform():
            place = one(c, 'SELECT id, verified, actor_id FROM sensitive_places WHERE id=%s AND site_id=%s FOR UPDATE', (place_id, site_id))
            if not place:
                fail(404, 'Sensitive place is not available at this site.')
            if place['verified']:
                fail(409, 'This sensitive place is already verified.')
            if place['actor_id'] is not None and str(place['actor_id']) == str(u['id']):
                fail(403, 'A configuration owner other than the person who added this place must verify it.')
            c.execute(
                'UPDATE sensitive_places SET verified=true, verified_at=clock_timestamp(), verified_by=%s WHERE id=%s',
                (u['id'], place_id),
            )
            _audit(c, u, request, 'sensitive_place_verified', place_id)
            _audit(c, u, request, 'site_sensitive_places_changed', site_id)
            return one(c, f'SELECT {PLACE_COLUMNS} FROM sensitive_places WHERE id=%s', (place_id,))

        result = command(c, u, request, body.model_dump(mode='json'), perform)
    return {'data': safe(result), 'request_id': request.state.request_id}


@router.delete('/sites/{site_id}/sensitive-places/{place_id}')
def delete_sensitive_place(site_id: uuid.UUID, place_id: uuid.UUID, request: Request, u=Depends(actor)):
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id)
        place = one(c, 'SELECT verified FROM sensitive_places WHERE id=%s AND site_id=%s FOR UPDATE', (place_id, site_id))
        if not place:
            fail(404, 'Sensitive place is not available at this site.')
        if place['verified']:
            fail(409, 'Verified places are removed through a proposal that another configuration owner approves.')
        c.execute('DELETE FROM sensitive_places WHERE id=%s AND site_id=%s', (place_id, site_id))
        _audit(c, u, request, 'sensitive_place_deleted', place_id)
        _audit(c, u, request, 'site_sensitive_places_changed', site_id)
    return {'data': {'deleted': str(place_id)}, 'request_id': request.state.request_id}


@router.post('/sites/{site_id}/geofence/seed-demo')
def seed_demo_geofence(site_id: uuid.UUID, body: Explain, request: Request, u=Depends(actor)):
    # Synthetic, labelled demo fixture; never available in production.
    if os.environ.get('SHIELD_DEPLOYMENT_ENV') == 'production':
        fail(403, 'Demo geofence seeding is disabled in production.')
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id)

        def perform():
            if one(c, 'SELECT 1 FROM sites WHERE id=%s AND boundary IS NOT NULL', (site_id,)):
                fail(409, 'Clear the existing site boundary before loading demo geofence data.')
            raw = json.dumps(DEMO_CORRIDOR_POLYGON)
            c.execute(
                'UPDATE sites SET boundary=ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))::geography, '
                'buffer_m=500, boundary_source=%s, boundary_updated_at=clock_timestamp() WHERE id=%s',
                (raw, 'Synthetic Joda-Barbil demo corridor (22.10N, 85.38E; illustrative only)', site_id),
            )
            # Demo places start unverified too; a second configuration owner verifies them (#39).
            for name, kind, lon, lat in DEMO_SENSITIVE_PLACES:
                pid = str(uuid.uuid5(uuid.NAMESPACE_URL, f'shield-demo-sensitive/{site_id}/{name}'))
                c.execute(
                    'INSERT INTO sensitive_places(id,tenant_id,site_id,name,kind,location,source,actor_id,created_at) '
                    'VALUES(%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,%s,%s,clock_timestamp()) '
                    'ON CONFLICT(id) DO NOTHING',
                    (pid, u['tenant_id'], site_id, name, kind, lon, lat, 'Synthetic Joda-Barbil demo fixture (illustrative only)', u['id']),
                )
            _audit(c, u, request, 'site_geofence_demo_seeded', site_id)
            return {**site_geofence_summary(c, site_id), 'sensitive_places': list_sensitive_places(c, site_id)}

        result = command(c, u, request, body.model_dump(mode='json'), perform)
    return {'data': safe(result), 'request_id': request.state.request_id}


@router.post('/sites/{site_id}/sensitive-places/import-osm')
def import_osm_sensitive_places(site_id: uuid.UUID, body: Explain, request: Request, u=Depends(actor)):
    """Fetch nearby schools/hospitals/clinics from OpenStreetMap Overpass for the configured site bbox.

    The outbound request happens between two transactions so no database lock is
    held while waiting on the network. Idempotency is checked first (a retry with
    the same key replays without a new upstream call), then a per-site and
    per-actor cooldown bounds outbound request amplification.
    """
    payload_body = body.model_dump(mode='json')
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id, lock_mode='shared')
        replay = command_replay(c, u, request, payload_body)
        if replay is not None:
            return {'data': replay, 'request_id': request.state.request_id}
        bbox = one(
            c,
            'SELECT ST_YMin(boundary::geometry) AS s, ST_XMin(boundary::geometry) AS w, '
            'ST_YMax(boundary::geometry) AS n, ST_XMax(boundary::geometry) AS e, '
            'boundary_updated_at, md5(ST_AsBinary(boundary::geometry)) AS boundary_hash '
            'FROM sites WHERE id=%s AND boundary IS NOT NULL',
            (site_id,),
        )
        if not bbox:
            fail(422, 'Configure a site boundary polygon before importing OpenStreetMap places.')
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))', ('osm-import:' + str(site_id),))
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))', ('osm-import-actor:' + str(u['id']),))
        recent = one(
            c,
            "SELECT 1 FROM audit_events WHERE tenant_id=%s AND action='sensitive_places_osm_import_requested' "
            'AND (resource_id=%s OR actor_id=%s) AND created_at > clock_timestamp() - make_interval(secs => %s) LIMIT 1',
            (u['tenant_id'], site_id, u['id'], OSM_IMPORT_COOLDOWN_SECONDS),
        )
        if recent:
            return JSONResponse(
                {
                    'type': 'about:blank',
                    'title': 'Request could not be completed',
                    'status': 429,
                    'code': '429',
                    'detail': 'An OpenStreetMap import ran recently for this site or account. Wait a minute and retry.',
                    'request_id': request.state.request_id,
                },
                status_code=429,
                media_type='application/problem+json',
                headers={'Retry-After': str(OSM_IMPORT_COOLDOWN_SECONDS)},
            )
        _audit(c, u, request, 'sensitive_places_osm_import_requested', site_id)
    bounds = (
        max(-90.0, bbox['s'] - OSM_BBOX_PAD),
        max(-180.0, bbox['w'] - OSM_BBOX_PAD),
        min(90.0, bbox['n'] + OSM_BBOX_PAD),
        min(180.0, bbox['e'] + OSM_BBOX_PAD),
    )
    query = (
        f'[out:json][timeout:10];'
        f'(nwr["amenity"~"^(school|hospital|clinic)$"]'
        f'({bounds[0]},{bounds[1]},{bounds[2]},{bounds[3]}););'
        f'out center {OVERPASS_MAX_ELEMENTS};'
    )
    try:
        upstream = fetch_overpass(query)
    except OverpassUnavailable:
        fail(503, 'OpenStreetMap Overpass is unreachable right now. Add places manually or retry later.')

    candidates = [place for place in (osm_place(el, bounds) for el in upstream['elements'][:OVERPASS_MAX_ELEMENTS]) if place]
    with authorized_transaction(u) as c:
        _require_geofence_admin(c, u, site_id, lock_mode='exclusive')

        def perform():
            current = one(
                c,
                'SELECT boundary_updated_at, md5(ST_AsBinary(boundary::geometry)) AS boundary_hash '
                'FROM sites WHERE id=%s AND boundary IS NOT NULL',
                (site_id,),
            )
            if (
                not current
                or current['boundary_updated_at'] != bbox['boundary_updated_at']
                or current['boundary_hash'] != bbox['boundary_hash']
            ):
                fail(409, 'Site boundary changed during OpenStreetMap import. Run the import again.')
            imported = 0
            for osm_type, osm_id, kind, name, lon, lat in candidates:
                pid = str(uuid.uuid5(uuid.NAMESPACE_URL, f'shield-osm/{site_id}/{osm_type}/{osm_id}'))
                res = one(
                    c,
                    'INSERT INTO sensitive_places(id,tenant_id,site_id,name,kind,location,source,actor_id,created_at) '
                    'VALUES(%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,%s,%s,clock_timestamp()) '
                    'ON CONFLICT(id) DO NOTHING RETURNING id',
                    (pid, u['tenant_id'], site_id, name, kind, lon, lat, 'OpenStreetMap Overpass (unverified import)', u['id']),
                )
                if res:
                    imported += 1
            _audit(c, u, request, 'sensitive_places_osm_imported', site_id)
            return {'imported': imported, 'sensitive_places': list_sensitive_places(c, site_id)}

        result = command(c, u, request, payload_body, perform)
    return {'data': safe(result), 'request_id': request.state.request_id}
