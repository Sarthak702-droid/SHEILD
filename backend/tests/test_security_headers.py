"""Keep the API and static shell's browser protections aligned."""
import json
from pathlib import Path

from fastapi.testclient import TestClient
from backend.app.main import app


def test_static_and_api_headers_allow_map_tiles_and_scope_browser_permissions():
    config = json.loads((Path(__file__).resolve().parents[2] / 'vercel.json').read_text())
    static = {h['key'].lower(): h['value'] for group in config['headers']
              if group['source'] == '/(.*)' for h in group['headers']}
    with TestClient(app) as client:
        response = client.get('/api/v1/health/live')
    assert response.status_code == 200
    assert response.headers['referrer-policy'] == static['referrer-policy'] == 'strict-origin'
    policy = 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()'
    assert response.headers['permissions-policy'] == static['permissions-policy'] == policy

    def directives(csp):
        return {parts[0]: set(parts[1:]) for directive in csp.split(';')
                if (parts := directive.split())}

    api_csp = directives(response.headers['content-security-policy'])
    static_csp = directives(static['content-security-policy'])
    tiles = {'https://tile.openstreetmap.org', 'https://a.tile.openstreetmap.org',
             'https://b.tile.openstreetmap.org', 'https://c.tile.openstreetmap.org'}
    assert tiles <= api_csp['img-src']
    assert api_csp['img-src'] == static_csp['img-src']
    for name in ('default-src', 'script-src', 'style-src', 'object-src',
                 'base-uri', 'frame-ancestors', 'form-action'):
        assert api_csp[name] == static_csp[name]
