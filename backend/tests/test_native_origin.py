"""The Android app shell is the only cross-origin caller, and only when the deployment names it."""
import pytest
from fastapi.testclient import TestClient

from backend.app import security
from backend.app.main import app

SHELL = 'https://localhost'
PREFLIGHT = {'Origin': SHELL, 'Access-Control-Request-Method': 'POST',
             'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key,x-csrf-token'}


def test_cross_origin_access_is_off_by_default():
    assert security.NATIVE_ORIGINS == set()
    with TestClient(app) as client:
        config = client.get('/api/v1/auth/config', headers={'Origin': SHELL})
        preflight = client.options('/api/v1/reports', headers=PREFLIGHT)
        sent = client.post('/api/v1/session/logout', json={}, headers={'Origin': SHELL})
    assert config.status_code == 200 and 'access-control-allow-origin' not in config.headers
    assert 'access-control-allow-origin' not in preflight.headers
    assert sent.status_code == 403 and sent.json()['detail'] == 'Request origin is not allowed.'


def test_named_app_shell_gets_credentialless_cors_and_other_origins_get_none(monkeypatch):
    monkeypatch.setattr(security, 'NATIVE_ORIGINS', {SHELL})
    with TestClient(app) as client:
        preflight = client.options('/api/v1/reports', headers=PREFLIGHT)
        config = client.get('/api/v1/auth/config', headers={'Origin': SHELL})
        problem = client.get('/api/v1/session', headers={'Origin': SHELL})
        other = client.get('/api/v1/auth/config', headers={'Origin': 'https://untrusted.example'})
        other_preflight = client.options('/api/v1/reports', headers={**PREFLIGHT, 'Origin': 'https://untrusted.example'})
    assert preflight.status_code == 204
    assert preflight.headers['access-control-allow-origin'] == SHELL
    allowed = {name.strip().lower() for name in preflight.headers['access-control-allow-headers'].split(',')}
    assert {'authorization', 'content-type', 'idempotency-key', 'x-csrf-token'} <= allowed
    assert {'POST', 'PUT'} <= {name.strip() for name in preflight.headers['access-control-allow-methods'].split(',')}
    for response in (preflight, config, problem):
        assert response.headers['access-control-allow-origin'] == SHELL
        assert 'access-control-allow-credentials' not in response.headers
        assert 'origin' in response.headers['vary'].lower()
    # A browser must be able to read why a request was refused.
    assert problem.status_code == 401
    for response in (other, other_preflight):
        assert 'access-control-allow-origin' not in response.headers


def test_only_app_shell_origins_can_be_named():
    assert security.app_shell_origins('') == set()
    assert security.app_shell_origins(' https://localhost/ , capacitor://localhost') == {'https://localhost', 'capacitor://localhost'}
    for value in ('https://other.example', 'http://localhost', 'https://localhost:8443', '*'):
        with pytest.raises(RuntimeError):
            security.app_shell_origins(value)
