import copy
import uuid
from datetime import datetime, timedelta, timezone

from backend.app.configuration import DEFAULT
from test_admin_p1 import owner, sandbox
from test_m0 import SITE, USER, admin, login, post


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


def test_geofence_rbac_soft_flagging_priority_proximity_and_map(owner, monkeypatch):
    manager = owner
    reporter = login('reporter')
    reviewer = login('reviewer')
    inspector = login('inspector')
    outsider = login('outsider')

    assert reporter.post('/api/v1/sites/' + str(SITE) + '/geofence/seed-demo', json={'reason': 'Denied'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    assert reviewer.put('/api/v1/sites/' + str(SITE) + '/geofence/boundary', json={'boundary_geojson': None, 'buffer_m': 500, 'boundary_source': '', 'reason': 'Denied'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    assert outsider.get('/api/v1/sites/' + str(SITE) + '/geofence').status_code == 403

    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'production')
    assert manager.post('/api/v1/sites/' + str(SITE) + '/geofence/seed-demo', json={'reason': 'Blocked in prod'}, headers={'Idempotency-Key': str(uuid.uuid4())}).status_code == 403
    monkeypatch.setenv('SHIELD_DEPLOYMENT_ENV', 'test')

    bad_geo = manager.put(
        '/api/v1/sites/' + str(SITE) + '/geofence/boundary',
        json={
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

        custom_place = post(
            manager,
            f'/sites/{SITE}/sensitive-places',
            {
                'name': 'Synthetic Temporary Test Clinic',
                'kind': 'clinic',
                'longitude': 85.3802,
                'latitude': 22.1002,
                'source': 'Synthetic test clinic',
                'verified': True,
                'reason': 'Test verified distance auto-calculation and deletion',
            },
            status=201,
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

        # Delete custom sensitive place even while referenced by reports (ON DELETE SET NULL)
        del_res = manager.delete(f"/api/v1/sites/{SITE}/sensitive-places/{custom_place['id']}")
        assert del_res.status_code == 200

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
    import json
    from backend.app import geofencing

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
        closer = post(
            manager,
            f'/sites/{SITE}/sensitive-places',
            {
                'name': 'Closer Synthetic Clinic',
                'kind': 'clinic',
                'longitude': 85.3820,
                'latitude': 22.1020,
                'source': 'Edge test',
                'verified': True,
                'reason': 'Verify nearest_sensitive_id updates live with distance',
            },
            status=201,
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
                'verified': True,
                'reason': 'Trigger priority queue invalidation',
            },
            status=201,
        )
        q2 = reviewer.get(
            f'/api/v1/sites/{SITE}/priority-queue',
            params={'cursor': created['case_id'], 'as_of': q1['as_of'], 'snapshot': q1['snapshot']},
        )
        assert q2.status_code == 409

        # Overpass import preserves 0.0 latitude/longitude coordinates
        class _Resp:
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def read(self):
                return json.dumps({
                    'elements': [{'type': 'node', 'id': 99001, 'lat': 0, 'lon': 0, 'tags': {'amenity': 'school', 'name': 'Equator Zero Node'}}]
                }).encode('utf-8')
        monkeypatch.setattr(geofencing.urllib.request, 'urlopen', lambda *a, **kw: _Resp())
        imp = post(manager, f'/sites/{SITE}/sensitive-places/import-osm', {'reason': 'Test zero coordinate preservation'})
        assert imp['imported'] == 1
        assert any(sp['latitude'] == 0.0 and sp['longitude'] == 0.0 and sp['name'] == 'Equator Zero Node' for sp in imp['sensitive_places'])

        # Changing the site boundary while Overpass is in flight rejects stale import with 409
        def _mutating_urlopen(*a, **kw):
            with admin() as c:
                c.execute('UPDATE sites SET boundary_updated_at=clock_timestamp() WHERE id=%s', (SITE,))
            return _Resp()

        monkeypatch.setattr(geofencing.urllib.request, 'urlopen', _mutating_urlopen)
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
