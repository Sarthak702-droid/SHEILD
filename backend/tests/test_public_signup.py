import hashlib
import os
import uuid

import psycopg
from fastapi.testclient import TestClient
from backend.app.main import app

ORIGIN = {'Origin': 'http://testserver'}


def signup(client, email=None, **extra):
    return client.post('/api/v1/session/signup', headers=ORIGIN, json={
        'identifier': email or f'{uuid.uuid4().hex}@example.test',
        'display_name': 'Public account', 'password': 'a-long-public-password', **extra,
    })


def test_public_signup_creates_private_account_and_can_login_again():
    email = f'{uuid.uuid4().hex}@example.test'
    with TestClient(app) as client:
        response = signup(client, email.upper())
        assert response.status_code == 201, response.text
        assert response.cookies.get('shield_session')
        session = client.get('/api/v1/session').json()['data']
        assert session['identifier'] == email
        assert session['display_name'] == 'Public account'
        assert session['memberships'] == []
        assert session['default_route'] == '/dashboard'
        assert client.get('/api/v1/cases', params={'site_id': str(uuid.uuid4())}).status_code == 403
        assert client.post('/api/v1/session/logout', headers={**ORIGIN, 'X-CSRF-Token': session['csrf_token']}).status_code == 200
        assert client.get('/api/v1/session').status_code == 401
        result = client.post('/api/v1/session/login', headers=ORIGIN, json={'identifier': email, 'password': 'a-long-public-password'})
        assert result.status_code == 200
        assert client.get('/api/v1/session').json()['data']['id'] == session['id']
        duplicate = signup(client, email)
        assert duplicate.status_code == 409
        assert client.get('/api/v1/session').json()['data']['id'] == session['id']
    with psycopg.connect(os.environ['ADMIN_DATABASE_URL']) as connection:
        row = connection.execute('SELECT password_hash FROM users WHERE identifier=%s', (email,)).fetchone()
        assert row[0].startswith('$argon2')


def test_public_signup_rejects_invalid_details_and_caller_chosen_authority():
    with TestClient(app) as client:
        for extra in ({'password': 'short'}, {'identifier': 'invalid'}, {'display_name': '   '}, {'role': 'reviewer'}, {'tenant_id': str(uuid.uuid4())}):
            assert signup(client, **extra).status_code == 422
        assert client.post('/api/v1/session/signup', json={'identifier': 'valid@example.test', 'display_name': 'Name', 'password': 'long-enough-password'}).status_code == 403


def test_public_signup_rate_limit():
    key = hashlib.sha256(b'signup:testclient').hexdigest()
    with psycopg.connect(os.environ['ADMIN_DATABASE_URL']) as connection:
        connection.execute('DELETE FROM login_attempts WHERE key_hash=%s', (key,))
        connection.execute('INSERT INTO login_attempts(key_hash) SELECT %s FROM generate_series(1,10)', (key,))
    try:
        with TestClient(app) as client:
            assert signup(client).status_code == 429
    finally:
        with psycopg.connect(os.environ['ADMIN_DATABASE_URL']) as connection:
            connection.execute('DELETE FROM login_attempts WHERE key_hash=%s', (key,))
