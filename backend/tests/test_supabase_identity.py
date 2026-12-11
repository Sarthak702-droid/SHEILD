"""Identity normalization regressions; no database or live provider required."""
import base64
import json
import time
import uuid

import httpx
import pytest

from backend.app import supabase_auth


@pytest.mark.parametrize('email', [None, '', '  Invited@Example.test  '])
@pytest.mark.parametrize('factors', [None, [], [{'status': 'unverified'}], [{'status': 'verified'}]])
def test_nullable_identity_fields(monkeypatch, email, factors):
    origin = 'https://unit-project.supabase.co'
    user_id, session_id = uuid.uuid4(), uuid.uuid4()
    claims = {'sub': str(user_id), 'session_id': str(session_id),
              'iss': origin + '/auth/v1', 'aud': 'authenticated',
              'exp': int(time.time()) + 3600}
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip('=')
    bearer = 'header.' + payload + '.fixture-signature'
    monkeypatch.setattr(supabase_auth, 'SUPABASE_URL', origin)

    def provider_response(url, **kwargs):
        assert url == origin + '/auth/v1/user'
        assert kwargs['headers']['Authorization'] == 'Bearer ' + bearer
        return httpx.Response(200, json={
            'id': str(user_id), 'email_confirmed_at': '2026-12-04T00:00:00Z',
            'email': email, 'factors': factors})

    monkeypatch.setattr(supabase_auth.HTTP_CLIENT, 'get', provider_response)
    identity = supabase_auth.verified_identity(bearer)
    assert identity['user_id'] == user_id
    assert identity['session_id'] == session_id
    assert identity['email'] == (email or '').strip().lower()
    assert identity['mfa_enrolled'] is (factors == [{'status': 'verified'}])
