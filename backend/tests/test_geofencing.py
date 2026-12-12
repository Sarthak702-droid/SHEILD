import copy
import json
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import psycopg
import pytest

from backend.app import geofencing
from backend.app.configuration import DEFAULT
from test_admin_p1 import owner, sandbox
from test_m0 import SITE, TENANT, USER, admin, login, post


def _enable_tools(manager, enabled: bool):
    route = '/sites/' + str(SITE) + '/configuration'
    current = manager.get('/api/v1' + route).json()['data']
    config = copy.deepcopy(DEFAULT)
    if enabled:
        config['features'] = {k: True for k in ['priority_rules', 'related_observations', 'observation_map']}
    else:
        config['features'] = {k: False for k in ['priority_rules', 'related_observations', 'observation_map', 'visual_cue_ai']}
    proposed = post(manager, route + '/proposals', {'expected_version': current['version'], 'configuration': config, 'reason': 'Geofencing test toggle'})
    post(manager, route + '/' + str(proposed['version']) + '/publish', {'expected_version': current['version'], 'reason': 'Geofencing test owner approval'})


def _mock_overpass(monkeypatch, handler):
    calls = []

    def recorded(request):
        calls.append(request)
        return handler(request)

    # Keep the production client's redirect policy; swap only the transport (no network, no DNS).
    client = httpx.Client(transport=httpx.MockTransport(recorded), follow_redirects=geofencing.OVERPASS_CLIENT.follow_redirects)
    monkeypatch.setattr(geofencing, 'OVERPASS_CLIENT', client)
    monkeypatch.setattr(geofencing, '_resolve_addresses', lambda host, port: ['93.184.216.34'])
    return calls


def _overpass_json(elements):
    return lambda request: httpx.Response(200, json={'elements': elements})


def _add_verified_place(manager, body):
    created = post(manager, f'/sites/{SITE}/sensitive-places', {**body, 'verified': False}, status=201)
    return post(manager.configuration_approver, f"/sites/{SITE}/sensitive-places/{created['id']}/verify", {'reason': 'Independent owner verified coordinate'})


def test_geofence_rbac_soft_flagging_priority_proximity_and_map(owner, monkeypatch):
    manager = owner
    reporter = login('reporter')
    reviewer = login('reviewer')
    inspector = login('inspector')
    outsider = login('outsider')

    assert reporter.post('/api/v1/sites/' + str(SITE) + '/geofence/seed-demo', json={'reason': 'Denied'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    assert reviewer.post('/api/v1/sites/' + str(SITE) + '/geofence/proposals', json={'action': 'set_boundary', 'expected_boundary_updated_at': None, 'boundary_geojson': None, 'buffer_m': 500, 'boundary_source': '', 'reason': 'Denied'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    assert outsider.get('/api/v1/sites/' + str(SITE) + '/geofence').status_code == 403

    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'production')
    assert manager.post('/api/v1/sites/' + str(SITE) + '/geofence/seed-demo', json={'reason': 'Blocked in prod'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'test')

    bad_geo = manager.post(
        '/api/v1/sites/' + str(SITE) + '/geofence/proposals',
        json={
            'action': 'set_boundary',
            'expected_boundary_updated_at': None,
            'boundary_geojson': {'type': 'Point', 'coordinates': [85.38, 22.10]},
            'buffer_m': 500,
            'boundary_source': 'Invalid',
            'reason': 'Should reject Point geometry',
        },
        headers={'Idempotency-Key': str(uuid.uuid4())},
    )
    assert bad_geo.status_code == 422

    _enable_tools(manager, True)
    try:
        seeded = post(manager, f'/sites/{SITE}/geofence/seed-demo', {'reason': 'Synthetic Joda-Barbil demo geofence'})
        assert seeded['has_boundary'] is True
        assert seeded['buffer_m'] == 500
        assert len(seeded['sensitive_places']) == 3

        # Re-seeding while a boundary already exists returns 409 so real corridors aren't overwritten
        reseed = manager.post('/api/v1/sites/' + str(SITE) + '/geofence/seed-demo', json={'reason': 'Re-seed blocked'}, headers={'Idempotency-Key': str(uuid.uuid4())})
        assert reseed.status_code == 409

        boot = reporter.get(f'/api/v1/bootstrap?site_id={SITE}').json()['data']
        assert boot['geofence']['has_boundary'] is True
        assert boot['geofence']['buffer_m'] == 500

        custom_place = _add_verified_place(
            manager,
            {
                'name': 'Synthetic Temporary Test Clinic',
                'kind': 'clinic',
                'longitude': 85.3802,
                'latitude': 22.1002,
                'source': 'Synthetic test clinic',
                'reason': 'Test verified distance auto-calculation and deletion',
            },
        )

        # Adding an even closer unverified place must NOT hide the verified place from priority N scoring
        post(
            manager,
            f'/sites/{SITE}/sensitive-places',
            {
                'name': 'Unverified Closer Shelter',
                'kind': 'settlement',
                'longitude': 85.3800,
                'latitude': 22.1000,
                'source': 'Unverified field note',
                'verified': False,
                'reason': 'Verify unverified closer place does not mask verified place for N',
            },
            status=201,
        )

        now = datetime.now(timezone.utc).isoformat()
        inside = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'location': {'longitude': 85.3800, 'latitude': 22.1000, 'accuracy_m': 15},
                'landmark_text': 'Inside Joda corridor',
            },
            status=201,
        )
        assert inside['geofence_status'] == 'inside_site'
        assert inside['boundary_distance_m'] == 0.0

        # Non-reviewer callers must not see nearest_sensitive_* proximity fields in report_view
        rep_view = reporter.get(f"/api/v1/reports/{inside['report_id']}").json()['data']
        assert 'nearest_sensitive_id' not in rep_view
        assert 'nearest_sensitive_m' not in rep_view
        assert rep_view['nearest_sensitive'] is None

        buf = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'location': {'longitude': 85.3970, 'latitude': 22.1000, 'accuracy_m': 20},
                'landmark_text': 'Buffer zone ~206m east',
            },
            status=201,
        )
        assert buf['geofence_status'] == 'buffer_zone'
        assert 0 < buf['boundary_distance_m'] <= 500

        outside = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'location': {'longitude': 85.5000, 'latitude': 22.2500, 'accuracy_m': 20},
                'landmark_text': 'Outside corridor still accepted',
            },
            status=201,
        )
        assert outside['geofence_status'] == 'outside_site'
        assert outside['boundary_distance_m'] > 500

        landmark = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'landmark_text': 'Landmark only near crossing',
            },
            status=201,
        )
        assert landmark['geofence_status'] == 'landmark_only'

        # Priority auto-N uses nearest verified sensitive place even if a closer unverified place exists
        prio_inside = reviewer.get(f"/api/v1/cases/{inside['case_id']}/priority").json()['data']
        assert prio_inside['suggested_sensitive']['name'] == 'Unverified Closer Shelter'
        assert prio_inside['suggested_sensitive']['verified'] is False
        assert prio_inside['components']['N'] is not None and prio_inside['components']['N'] > 0.8

        # Unverified nearest place suggests metadata, while N uses nearest verified place (>500m -> 0)
        unverified_near = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'location': {'longitude': 85.3746, 'latitude': 22.0969, 'accuracy_m': 15},
                'landmark_text': 'Near unverified clinic fixture',
            },
            status=201,
        )
        prio_unverified = reviewer.get(f"/api/v1/cases/{unverified_near['case_id']}/priority").json()['data']
        assert prio_unverified['suggested_sensitive']['verified'] is False
        assert prio_unverified['components']['N'] == 0

        # Removing a verified place needs a second owner; then it is deleted even while
        # referenced by reports (ON DELETE SET NULL)
        assert manager.delete(f"/api/v1/sites/{SITE}/sensitive-places/{custom_place['id']}").status_code == 409
        removal = post(manager, f'/sites/{SITE}/geofence/proposals', {'action': 'remove_place', 'place_id': custom_place['id'], 'reason': 'Temporary clinic closed'}, status=201)
        post(manager.configuration_approver, f"/sites/{SITE}/geofence/proposals/{removal['id']}/decision", {'decision': 'approved', 'reason': 'Confirmed closure'})

        # Inspector visit proximity check
        c_detail = reviewer.get(f"/api/v1/cases/{inside['case_id']}").json()['data']
        assert c_detail['report']['geofence_status'] == 'inside_site'
        rev = post(
            reviewer,
            f"/cases/{inside['case_id']}/review",
            {'expected_version': c_detail['version'], 'decision': 'accept_for_inspection', 'visual_relevance': 'relevant', 'note': 'Accept for field visit'},
        )
        assigned = post(
            reviewer,
            f"/cases/{inside['case_id']}/assign",
            {
                'expected_version': rev['case_version'],
                'assignee_id': str(USER['inspector']['id']),
                'due_at': (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(),
                'instructions': 'Check dust near corridor',
            },
        )
        insp = post(
            inspector,
            f"/tasks/{assigned['task_id']}/inspections",
            {
                'expected_version': assigned['task_version'],
                'finding': 'visible_dust_observed',
                'visited_at': datetime.now(timezone.utc).isoformat(),
                'note': 'Dust observed along haul road',
                'location': {'longitude': 85.3804, 'latitude': 22.1004, 'accuracy_m': 12, 'source': 'device_gps'},
            },
            status=201,
        )
        assert insp['visit_distance_m'] is not None and insp['visit_distance_m'] < 150
        c_after = reviewer.get(f"/api/v1/cases/{inside['case_id']}").json()['data']
        assert c_after['results'][0]['visit_distance_m'] == insp['visit_distance_m']

        # Observation map returns boundary, sensitive places, fuzzed points (>=1600m) and summary
        day = datetime.now(timezone.utc).date().isoformat()
        mapped = reviewer.get(f'/api/v1/sites/{SITE}/map?received_from={day}&received_to={day}&tz=UTC')
        assert mapped.status_code == 200
        mdata = mapped.json()['data']
        assert mdata['boundary_geojson']['type'] == 'MultiPolygon'
        assert len(mdata['sensitive_places']) == 4
        assert mdata['geofence_summary']['inside_site'] >= 1
        assert mdata['geofence_summary']['buffer_zone'] >= 1
        assert mdata['geofence_summary']['outside_site'] >= 1
        assert all(float(p['uncertainty_m']) >= 1600 for p in mdata['points'])

        # When only unverified sensitive places remain, N becomes None (unknown) until verified
        with admin() as c:
            c.execute('DELETE FROM sensitive_places WHERE site_id=%s AND verified', (SITE,))
        prio_only_unverified = reviewer.get(f"/api/v1/cases/{unverified_near['case_id']}/priority").json()['data']
        assert prio_only_unverified['suggested_sensitive']['verified'] is False
        assert prio_only_unverified['components']['N'] is None
    finally:
        with admin() as c:
            c.execute('UPDATE sites SET boundary=NULL, buffer_m=500, boundary_source=%s, boundary_updated_at=NULL WHERE id=%s', ('', SITE))
            c.execute('DELETE FROM sensitive_places WHERE site_id=%s', (SITE,))
        _enable_tools(manager, False)


def test_geofencing_live_id_sync_queue_invalidation_and_zero_coords(owner, monkeypatch):
    manager = owner
    reporter = login('reporter')
    reviewer = login('reviewer')
    _enable_tools(manager, True)
    try:
        post(manager, f'/sites/{SITE}/geofence/seed-demo', {'reason': 'Seed geofence for edge cases'})
        now = datetime.now(timezone.utc).isoformat()
        created = post(
            reporter,
            '/reports',
            {
                'client_report_id': str(uuid.uuid4()),
                'site_id': str(SITE),
                'observed_at': now,
                'category': 'dust_event',
                'location': {'longitude': 85.3820, 'latitude': 22.1020, 'accuracy_m': 15},
                'landmark_text': 'Near corridor school initially',
            },
            status=201,
        )
        before = reviewer.get(f"/api/v1/reports/{created['report_id']}").json()['data']
        closer = _add_verified_place(
            manager,
            {
                'name': 'Closer Synthetic Clinic',
                'kind': 'clinic',
                'longitude': 85.3820,
                'latitude': 22.1020,
                'source': 'Edge test',
                'reason': 'Verify nearest_sensitive_id updates live with distance',
            },
        )
        after = reviewer.get(f"/api/v1/reports/{created['report_id']}").json()['data']
        assert before['nearest_sensitive_id'] != closer['id']
        assert after['nearest_sensitive_id'] == closer['id']
        assert after['nearest_sensitive_m'] == 0.0

        # Cross-site sensitive-place audit does not invalidate an unaffected site's queue,
        # while same-site changes invalidate immediately after as_of.
        with admin() as c:
            c.execute(
                'INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) '
                "VALUES(%s,(SELECT tenant_id FROM sites WHERE id=%s),%s,'site_sensitive_places_changed',%s,'cross-site-test')",
                (str(uuid.uuid4()), SITE, USER['admin']['id'], str(uuid.uuid4())),
            )
        q1 = reviewer.get(f'/api/v1/sites/{SITE}/priority-queue').json()
        q1_same = reviewer.get(
            f'/api/v1/sites/{SITE}/priority-queue',
            params={'cursor': created['case_id'], 'as_of': q1['as_of'], 'snapshot': q1['snapshot']},
        )
        assert q1_same.status_code == 200
        post(
            manager,
            f'/sites/{SITE}/sensitive-places',
            {
                'name': 'Between-Page Clinic',
                'kind': 'clinic',
                'longitude': 85.3830,
                'latitude': 22.1030,
                'source': 'Edge test',
                'reason': 'Trigger priority queue invalidation',
            },
            status=201,
        )
        q2 = reviewer.get(
            f'/api/v1/sites/{SITE}/priority-queue',
            params={'cursor': created['case_id'], 'as_of': q1['as_of'], 'snapshot': q1['snapshot']},
        )
        assert q2.status_code == 409

        # Overpass import preserves 0.0 latitude/longitude coordinates (boundary around the origin)
        monkeypatch.setattr(geofencing, 'OSM_IMPORT_COOLDOWN_SECONDS', 0)
        with admin() as c:
            c.execute(
                "UPDATE sites SET boundary=ST_Multi(ST_GeomFromText('POLYGON((-0.01 -0.01,0.01 -0.01,0.01 0.01,-0.01 0.01,-0.01 -0.01))',4326))::geography, "
                'boundary_updated_at=clock_timestamp() WHERE id=%s',
                (SITE,),
            )
        zero = [{'type': 'node', 'id': 99001, 'lat': 0, 'lon': 0, 'tags': {'amenity': 'school', 'name': 'Equator Zero Node'}}]
        _mock_overpass(monkeypatch, _overpass_json(zero))
        imp = post(manager, f'/sites/{SITE}/sensitive-places/import-osm', {'reason': 'Test zero coordinate preservation'})
        assert imp['imported'] == 1
        assert any(sp['latitude'] == 0.0 and sp['longitude'] == 0.0 and sp['name'] == 'Equator Zero Node' and sp['verified'] is False for sp in imp['sensitive_places'])

        # Changing the site boundary while Overpass is in flight rejects stale import with 409
        def _mutating(request):
            with admin() as c:
                c.execute('UPDATE sites SET boundary_updated_at=clock_timestamp() WHERE id=%s', (SITE,))
            return httpx.Response(200, json={'elements': zero})

        _mock_overpass(monkeypatch, _mutating)
        stale_imp = manager.post(
            f'/api/v1/sites/{SITE}/sensitive-places/import-osm',
            json={'reason': 'Should detect mid-flight boundary change'},
            headers={'Idempotency-Key': str(uuid.uuid4())},
        )
        assert stale_imp.status_code == 409
    finally:
        with admin() as c:
            c.execute('UPDATE sites SET boundary=NULL, buffer_m=500, boundary_source=%s, boundary_updated_at=NULL WHERE id=%s', ('', SITE))
            c.execute('DELETE FROM sensitive_places WHERE site_id=%s', (SITE,))
        _enable_tools(manager, False)


# --- #35: Overpass importer hardening -------------------------------------------------

@pytest.mark.parametrize('url', [
    'http://overpass-api.de/api/interpreter',
    'https://user:pw@overpass-api.de/api/interpreter',
    'https://overpass-api.de/api/interpreter?data=x',
    'https://overpass-api.de/api/interpreter#frag',
    'https://overpass-api.de:8443/api/interpreter',
    'https://localhost/api', 'https://127.0.0.1/api', 'https://[::1]/api', 'https://[::ffff:127.0.0.1]/api',
    'https://10.0.0.5/api', 'https://192.168.1.2/api', 'https://169.254.169.254/latest', 'https://100.64.0.1/api',
    'https://2130706433/api', 'https://0x7f.1/api', 'https://metadata.internal/api', 'https://printer.local/api',
    'https:///api', ' https://overpass-api.de/api/interpreter', '',
])
def test_overpass_url_rejects_unsafe_endpoints(url, monkeypatch):
    monkeypatch.setenv('SHIELD_LOCAL_DEMO', '0')
    with pytest.raises(RuntimeError):
        geofencing.overpass_endpoint(url)


def test_overpass_url_accepts_public_https_and_loopback_only_in_local_test_mode(monkeypatch):
    monkeypatch.setenv('SHIELD_LOCAL_DEMO', '0')
    assert geofencing.overpass_endpoint('https://overpass-api.de/api/interpreter') == 'https://overpass-api.de/api/interpreter'
    assert geofencing.overpass_endpoint('https://overpass.kumi.systems:443/api/interpreter').startswith('https://overpass.kumi.systems')
    monkeypatch.setenv('SHIELD_LOCAL_DEMO', '1')
    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'test')
    assert geofencing.overpass_endpoint('http://127.0.0.1:9911/api') == 'http://127.0.0.1:9911/api'
    with pytest.raises(RuntimeError):
        geofencing.overpass_endpoint('http://10.0.0.5/api')
    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'production')
    with pytest.raises(RuntimeError):
        geofencing.overpass_endpoint('http://127.0.0.1:9911/api')


def test_overpass_fetch_refuses_redirects_oversized_and_non_finite_bodies(monkeypatch):
    monkeypatch.delenv('SHIELD_OVERPASS_URL', raising=False)
    assert geofencing.OVERPASS_CLIENT.follow_redirects is False
    calls = _mock_overpass(monkeypatch, lambda request: httpx.Response(302, headers={'Location': 'http://169.254.169.254/latest/meta-data'}))
    with pytest.raises(geofencing.OverpassUnavailable):
        geofencing.fetch_overpass('[out:json];')
    assert [str(r.url) for r in calls] == ['https://overpass-api.de/api/interpreter']

    monkeypatch.setattr(geofencing, 'OVERPASS_MAX_BYTES', 64)
    _mock_overpass(monkeypatch, lambda request: httpx.Response(200, content=b'{"elements":[' + b' ' * 200 + b']}'))
    with pytest.raises(geofencing.OverpassUnavailable):
        geofencing.fetch_overpass('[out:json];')

    def chunked(request):
        return httpx.Response(200, content=iter([b'{"elements":['] + [b' ' * 16] * 10 + [b']}']))

    _mock_overpass(monkeypatch, chunked)
    with pytest.raises(geofencing.OverpassUnavailable):
        geofencing.fetch_overpass('[out:json];')

    monkeypatch.setattr(geofencing, 'OVERPASS_MAX_BYTES', 1024)
    for body in (b'{"elements":[{"lat":NaN}]}', b'[1,2]', b'{"elements":{}}', b'\xff\xfe'):
        _mock_overpass(monkeypatch, lambda request, body=body: httpx.Response(200, content=body))
        with pytest.raises(geofencing.OverpassUnavailable):
            geofencing.fetch_overpass('[out:json];')
    # A valid gzip body that would decode fine is still refused: the cap must apply to wire bytes.
    import gzip as _gzip
    packed = _gzip.compress(b'{"elements":[]}')
    gzip_calls = _mock_overpass(monkeypatch, lambda request: httpx.Response(200, headers={'Content-Encoding': 'gzip'}, stream=httpx.ByteStream(packed)))
    with pytest.raises(geofencing.OverpassUnavailable, match='encoded body'):
        geofencing.fetch_overpass('[out:json];')
    assert gzip_calls[0].headers['accept-encoding'] == 'identity'
    # Overpass runtime errors arrive as HTTP 200 with a remark; they are not an empty success.
    _mock_overpass(monkeypatch, lambda request: httpx.Response(200, json={'elements': [], 'remark': 'runtime error: Query timed out in "query" at line 1 after 10 seconds.'}))
    with pytest.raises(geofencing.OverpassUnavailable, match='runtime error'):
        geofencing.fetch_overpass('[out:json];')
    _mock_overpass(monkeypatch, lambda request: httpx.Response(200, json={'elements': []}))
    assert geofencing.fetch_overpass('[out:json];') == {'elements': []}

    # A public-looking hostname that resolves to an internal address is refused before connecting.
    calls = _mock_overpass(monkeypatch, lambda request: httpx.Response(200, json={'elements': []}))
    for internal in (['10.1.2.3'], ['93.184.216.34', '169.254.169.254'], ['::1'], []):
        monkeypatch.setattr(geofencing, '_resolve_addresses', lambda host, port, internal=internal: internal)
        with pytest.raises(geofencing.OverpassUnavailable):
            geofencing.fetch_overpass('[out:json];')
    assert calls == []

    # The total deadline holds even when the upstream stalls.
    import threading as _threading
    import time as _time
    monkeypatch.setattr(geofencing, 'OVERPASS_TIMEOUT_SECONDS', 0.2)
    release = _threading.Event()
    _mock_overpass(monkeypatch, lambda request: (release.wait(10), httpx.Response(200, json={'elements': []}))[1])
    started = _time.monotonic()
    try:
        with pytest.raises(geofencing.OverpassUnavailable):
            geofencing.fetch_overpass('[out:json];')
        assert _time.monotonic() - started < 2
    finally:
        release.set()
        for worker in [t for t in _threading.enumerate() if t.name == 'overpass-fetch']:
            worker.join(5)


def test_osm_place_requires_finite_wgs84_coordinates_inside_query_bounds():
    bounds = (-1.0, -1.0, 1.0, 1.0)
    ok = {'type': 'way', 'id': 7, 'center': {'lat': 0.5, 'lon': -0.5}, 'tags': {'amenity': 'clinic', 'name': ' Clinic\x00 '}}
    assert geofencing.osm_place(ok, bounds) == ('way', 7, 'clinic', 'Clinic', -0.5, 0.5)
    unnamed = geofencing.osm_place({'type': 'node', 'id': 10 ** 250, 'lat': 0, 'lon': 0}, bounds)
    assert len(unnamed[3]) == 200
    for bad in (
        {'type': 'node', 'id': 1, 'lat': float('nan'), 'lon': 0},
        {'type': 'node', 'id': 1, 'lat': float('inf'), 'lon': 0},
        {'type': 'node', 'id': 1, 'lat': 10 ** 400, 'lon': 0},
        {'type': 'node', 'id': 1, 'lat': 95, 'lon': 0},
        {'type': 'node', 'id': 1, 'lat': 0, 'lon': 181},
        {'type': 'node', 'id': 1, 'lat': 5, 'lon': 5},
        {'type': 'node', 'id': 1, 'lat': True, 'lon': 0},
        {'type': 'node', 'id': '1', 'lat': 0, 'lon': 0},
        {'type': 'area', 'id': 1, 'lat': 0, 'lon': 0},
        'not-an-object',
    ):
        assert geofencing.osm_place(bad, bounds) is None


def test_osm_import_is_idempotent_rate_limited_and_skips_invalid_coordinates(owner, monkeypatch):
    manager = owner
    with admin() as c:  # Earlier tests' imports must not count toward this cooldown window.
        c.execute("DELETE FROM audit_events WHERE action='sensitive_places_osm_import_requested'")
    _enable_tools(manager, True)
    try:
        post(manager, f'/sites/{SITE}/geofence/seed-demo', {'reason': 'Seed geofence for OSM import'})
        elements = [
            {'type': 'node', 'id': 501, 'lat': 22.1, 'lon': 85.38, 'tags': {'amenity': 'school', 'name': 'Valid OSM school'}},
            {'type': 'node', 'id': 502, 'lat': 10 ** 400, 'lon': 85.38, 'tags': {'amenity': 'school'}},
            {'type': 'node', 'id': 503, 'lat': 95.0, 'lon': 85.38, 'tags': {'amenity': 'clinic'}},
            {'type': 'node', 'id': 504, 'lat': 48.85, 'lon': 2.35, 'tags': {'amenity': 'hospital', 'name': 'Far away'}},
        ]
        calls = _mock_overpass(monkeypatch, _overpass_json(elements))
        monkeypatch.setattr(geofencing, 'OSM_IMPORT_COOLDOWN_SECONDS', 60)
        key = str(uuid.uuid4())
        body = {'reason': 'Import nearby'}
        first = post(manager, f'/sites/{SITE}/sensitive-places/import-osm', body, key)
        assert first['imported'] == 1
        assert [p['name'] for p in first['sensitive_places'] if p['source'].startswith('OpenStreetMap')] == ['Valid OSM school']
        # Same key replays the stored response without another upstream request or cooldown hit.
        assert post(manager, f'/sites/{SITE}/sensitive-places/import-osm', body, key) == first
        assert len(calls) == 1
        # A new key inside the cooldown window is refused before any outbound request.
        again = manager.post(f'/api/v1/sites/{SITE}/sensitive-places/import-osm', json=body, headers={'Idempotency-Key': str(uuid.uuid4())})
        assert again.status_code == 429 and again.headers['retry-after'] == '60'
        assert len(calls) == 1
        # Reusing the key for different input is rejected.
        assert manager.post(f'/api/v1/sites/{SITE}/sensitive-places/import-osm', json={'reason': 'Different'}, headers={'Idempotency-Key': key}).status_code == 409
        # Upstream redirects surface as 503 and are never followed.
        monkeypatch.setattr(geofencing, 'OSM_IMPORT_COOLDOWN_SECONDS', 0)
        calls = _mock_overpass(monkeypatch, lambda request: httpx.Response(307, headers={'Location': 'http://127.0.0.1:5432/'}))
        redirected = manager.post(f'/api/v1/sites/{SITE}/sensitive-places/import-osm', json=body, headers={'Idempotency-Key': str(uuid.uuid4())})
        assert redirected.status_code == 503 and len(calls) == 1
    finally:
        with admin() as c:
            c.execute('UPDATE sites SET boundary=NULL, buffer_m=500, boundary_source=%s, boundary_updated_at=NULL WHERE id=%s', ('', SITE))
            c.execute('DELETE FROM sensitive_places WHERE site_id=%s', (SITE,))
        _enable_tools(manager, False)


# --- #39: dual control for geofence data ----------------------------------------------

SQUARE = {'type': 'Polygon', 'coordinates': [[[85.30, 22.00], [85.40, 22.00], [85.40, 22.10], [85.30, 22.10], [85.30, 22.00]]]}
# RFC 7946 positions may carry altitude; proposals store a 2-D boundary.
SQUARE_WITH_ALTITUDE = {'type': 'Polygon', 'coordinates': [[[x, y, 512.0] for x, y in SQUARE['coordinates'][0]]]}


def test_geofence_changes_need_a_second_configuration_owner(owner):
    manager, approver, reviewer = owner, owner.configuration_approver, login('reviewer')
    base = f'/sites/{SITE}'
    try:
        # verified=true cannot be set on create.
        r = manager.post(f'/api/v1{base}/sensitive-places', json={'name': 'Self-verified', 'kind': 'school', 'longitude': 85.35, 'latitude': 22.05, 'source': 'Field note', 'verified': True, 'reason': 'Try self verify'}, headers={'Idempotency-Key': str(uuid.uuid4())})
        assert r.status_code == 422
        place = post(manager, f'{base}/sensitive-places', {'name': 'Pending school', 'kind': 'school', 'longitude': 85.35, 'latitude': 22.05, 'source': 'Field note', 'reason': 'Add place'}, status=201)
        assert place['verified'] is False and place['verified_by'] is None

        # The creator (also a configuration owner) and non-owners cannot verify.
        verify = f"{base}/sensitive-places/{place['id']}/verify"
        assert manager.post('/api/v1' + verify, json={'reason': 'Self'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
        assert reviewer.post('/api/v1' + verify, json={'reason': 'Not owner'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
        verified = post(approver, verify, {'reason': 'Checked against district school list'})
        assert verified['verified'] is True and verified['verified_at'] and verified['verified_by'] == str(USER['reviewer2']['id'])
        assert approver.post('/api/v1' + verify, json={'reason': 'Again'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 409

        # The database refuses a creator verifying their own place, or a rewritten verifier, even if the API is bypassed.
        with admin() as c:
            with pytest.raises(Exception):
                with c.transaction():
                    c.execute('UPDATE sensitive_places SET verified_by=actor_id WHERE id=%s', (place['id'],))
            for forged in (None, USER['reviewer']['id']):
                with pytest.raises(Exception):
                    with c.transaction():
                        c.execute('UPDATE sensitive_places SET verified_by=%s WHERE id=%s', (forged, place['id']))

        # Boundary changes are proposals; nothing changes until another owner approves.
        proposal = post(manager, f'{base}/geofence/proposals', {'action': 'set_boundary', 'expected_boundary_updated_at': None, 'boundary_geojson': SQUARE_WITH_ALTITUDE, 'buffer_m': 250, 'boundary_source': 'Lease map sheet 4', 'reason': 'Initial boundary'}, status=201)
        assert proposal['status'] == 'awaiting_owner_approval'
        state = manager.get(f'/api/v1{base}/geofence').json()['data']
        assert state['has_boundary'] is False
        assert [p['status'] for p in state['proposals'] if p['id'] == proposal['id']] == ['pending']
        assert manager.post(f'/api/v1{base}/geofence/proposals', json={'action': 'set_boundary', 'expected_boundary_updated_at': None, 'boundary_geojson': None, 'reason': 'Second'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 409
        decision = f"/api/v1{base}/geofence/proposals/{proposal['id']}/decision"
        assert manager.post(decision, json={'decision': 'approved', 'reason': 'Self'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
        assert reviewer.post(decision, json={'decision': 'approved', 'reason': 'Not owner'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
        assert approver.post(decision, json={'decision': 'withdrawn', 'reason': 'Not mine'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
        post(approver, decision.removeprefix('/api/v1'), {'decision': 'approved', 'reason': 'Matches lease map'})
        state = manager.get(f'/api/v1{base}/geofence').json()['data']
        assert state['has_boundary'] is True and state['buffer_m'] == 250 and state['boundary_source'] == 'Lease map sheet 4'
        decided = next(p for p in state['proposals'] if p['id'] == proposal['id'])
        assert decided['status'] == 'approved' and decided['decided_by'] == str(USER['reviewer2']['id'])
        assert approver.post(decision, json={'decision': 'approved', 'reason': 'Again'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 409

        # A proposal must name the boundary revision it edited...
        old_revision = manager.post(f'/api/v1{base}/geofence/proposals', json={'action': 'set_boundary', 'expected_boundary_updated_at': None, 'boundary_geojson': None, 'reason': 'Edited before approval'}, headers={'Idempotency-Key': str(uuid.uuid4())})
        assert old_revision.status_code == 409
        assert manager.post(f'/api/v1{base}/geofence/proposals', json={'action': 'set_boundary', 'boundary_geojson': None, 'reason': 'No revision'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 422
        # ...and cannot be approved after the boundary moved again.
        stale = post(manager, f'{base}/geofence/proposals', {'action': 'set_boundary', 'expected_boundary_updated_at': state['boundary_updated_at'], 'boundary_geojson': None, 'reason': 'Clear boundary'}, status=201)
        with admin() as c:
            c.execute('UPDATE sites SET boundary_updated_at=clock_timestamp() WHERE id=%s', (SITE,))
        assert next(p for p in manager.get(f'/api/v1{base}/geofence').json()['data']['proposals'] if p['id'] == stale['id'])['status'] == 'superseded'
        stale_decision = f"/api/v1{base}/geofence/proposals/{stale['id']}/decision"
        assert approver.post(stale_decision, json={'decision': 'approved', 'reason': 'Late'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 409
        post(manager, stale_decision.removeprefix('/api/v1'), {'decision': 'withdrawn', 'reason': 'Superseded'})

        # Verified places are removed only through an approved proposal; unverified ones directly.
        assert manager.delete(f"/api/v1{base}/sensitive-places/{place['id']}").status_code == 409
        removal = post(manager, f'{base}/geofence/proposals', {'action': 'remove_place', 'place_id': place['id'], 'reason': 'School relocated'}, status=201)
        post(approver, f"{base}/geofence/proposals/{removal['id']}/decision", {'decision': 'rejected', 'reason': 'Still operating'})
        assert any(p['id'] == place['id'] for p in manager.get(f'/api/v1{base}/geofence').json()['data']['sensitive_places'])
        removal = post(manager, f'{base}/geofence/proposals', {'action': 'remove_place', 'place_id': place['id'], 'reason': 'School relocated, confirmed'}, status=201)
        post(approver, f"{base}/geofence/proposals/{removal['id']}/decision", {'decision': 'approved', 'reason': 'Relocation confirmed'})
        assert not any(p['id'] == place['id'] for p in manager.get(f'/api/v1{base}/geofence').json()['data']['sensitive_places'])
        loose = post(manager, f'{base}/sensitive-places', {'name': 'Unverified hut', 'kind': 'other', 'longitude': 85.35, 'latitude': 22.05, 'source': 'Note', 'reason': 'Add'}, status=201)
        loose_twin = post(manager, f'{base}/sensitive-places', {'name': 'Unverified shed', 'kind': 'other', 'longitude': 85.36, 'latitude': 22.06, 'source': 'Note', 'reason': 'Add'}, status=201)['id']
        assert manager.post(f'/api/v1{base}/geofence/proposals', json={'action': 'remove_place', 'place_id': loose['id'], 'reason': 'Remove'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 409
        assert manager.delete(f"/api/v1{base}/sensitive-places/{loose['id']}").status_code == 200
        with admin() as c:
            def audited(resource):
                return {r['action'] for r in c.execute('SELECT action FROM audit_events WHERE resource_id=%s', (resource,)).fetchall()}
            assert {'geofence_change_proposed', 'geofence_change_approved'} <= audited(proposal['id'])
            assert {'geofence_change_proposed', 'geofence_change_withdrawn'} <= audited(stale['id'])
            assert {'geofence_change_proposed', 'geofence_change_approved'} <= audited(removal['id'])
            assert {'sensitive_place_verified', 'sensitive_place_deleted'} <= audited(place['id'])
            rejected = c.execute("SELECT id FROM geofence_proposals WHERE place_id=%s AND status='rejected'", (place['id'],)).fetchone()['id']
            assert 'geofence_change_rejected' in audited(rejected)
            # Decided rows must carry their decider; verification transitions must name a verifier.
            with pytest.raises(Exception):
                with c.transaction():
                    c.execute("UPDATE geofence_proposals SET decided_by=NULL WHERE id=%s", (proposal['id'],))
            with pytest.raises(Exception):
                with c.transaction():
                    c.execute('UPDATE sensitive_places SET verified=true, verified_at=now() WHERE id=%s', (loose_twin,))
            # The application role cannot create a place in a verified state at all.
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                with c.transaction():
                    c.execute('SET LOCAL ROLE shield_app')
                    c.execute("SELECT set_config('app.tenant_id',%s,true)", (str(TENANT),))
                    c.execute(
                        'INSERT INTO sensitive_places(id,tenant_id,site_id,name,kind,location,source,verified,verified_at,actor_id) '
                        "VALUES(%s,%s,%s,'Forged','school',ST_SetSRID(ST_MakePoint(85.35,22.05),4326)::geography,'x',true,now(),%s)",
                        (str(uuid.uuid4()), TENANT, SITE, USER['admin']['id']),
                    )
    finally:
        with admin() as c:
            c.execute('DELETE FROM geofence_proposals WHERE site_id=%s', (SITE,))
            c.execute('UPDATE sites SET boundary=NULL, buffer_m=500, boundary_source=%s, boundary_updated_at=NULL WHERE id=%s', ('', SITE))
            c.execute('DELETE FROM sensitive_places WHERE site_id=%s', (SITE,))


def test_overpass_slow_header_drip_aborts_and_frees_semaphore_slot(monkeypatch):
    import socket as _socket
    import threading as _threading
    import time as _time
    stop = _threading.Event()
    server = _socket.socket(_socket.AF_INET, _socket.SOCK_STREAM)
    server.bind(('127.0.0.1', 0))
    server.listen(2)
    port = server.getsockname()[1]

    def serve():
        while not stop.is_set():
            server.settimeout(0.2)
            try:
                conn, _ = server.accept()
            except TimeoutError:
                continue
            with conn:
                conn.recv(4096)
                conn.sendall(b'HTTP/1.1 200 OK\r\n')
                # Slowly drip response headers so a per-read timeout alone would stall for minutes.
                while not stop.is_set():
                    try:
                        conn.sendall(b'X-Slow: 1\r\n')
                        _time.sleep(0.15)
                    except OSError:
                        break

    thread = _threading.Thread(target=serve, daemon=True)
    thread.start()
    monkeypatch.setenv('SHIELD_LOCAL_DEMO', '1')
    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'test')
    monkeypatch.setenv('SHIELD_OVERPASS_URL', f'http://127.0.0.1:{port}/api/interpreter')
    monkeypatch.setattr(geofencing, 'OVERPASS_TIMEOUT_SECONDS', 0.4)
    monkeypatch.setattr(geofencing, '_overpass_in_flight', _threading.BoundedSemaphore(1))
    try:
        started = _time.monotonic()
        with pytest.raises(geofencing.OverpassUnavailable):
            geofencing.fetch_overpass('[out:json];')
        assert _time.monotonic() - started < 2.0
        # The single semaphore permit must have been released once the aborted socket closed.
        _mock_overpass(monkeypatch, lambda request: httpx.Response(200, json={'elements': []}))
        assert geofencing.fetch_overpass('[out:json];') == {'elements': []}
    finally:
        stop.set()
        server.close()
        thread.join(2)
