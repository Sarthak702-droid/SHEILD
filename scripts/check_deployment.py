"""Local/pre-deploy checks. No network access, credentials, or GitHub Actions."""
import argparse
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


def project_origin(value):
    endpoint = urlsplit(value)
    if (endpoint.scheme != 'https' or not endpoint.hostname
            or endpoint.netloc != endpoint.hostname
            or endpoint.path or endpoint.query or endpoint.fragment
            or not re.fullmatch(r'[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?', endpoint.hostname)):
        raise ValueError('Supply an exact HTTPS Supabase origin without a path, credentials or port.')
    return value


def deployment_header(config):
    headers = [header for group in config['headers'] if group['source'] == '/(.*)'
               for header in group['headers'] if header['key'].lower() == 'content-security-policy']
    if len(headers) != 1:
        raise ValueError('Expected exactly one static Content-Security-Policy header.')
    return headers[0]


def check(root, origin, write=False):
    origin = project_origin(origin)
    target = root / 'vercel.json'
    config = json.loads(target.read_text())
    header = deployment_header(config)
    expected = "connect-src 'self' " + origin
    directives = [part.strip() for part in header['value'].split(';')]
    selected = [part for part in directives if part.split()[:1] == ['connect-src']]
    if len(selected) != 1:
        raise ValueError('Expected exactly one connect-src directive.')
    if write:
        header['value'] = '; '.join(expected if part == selected[0] else part for part in directives)
        target.write_text(json.dumps(config, indent=2) + '\n')
    elif selected[0] != expected:
        raise ValueError('Static CSP differs from the runtime Supabase origin. Regenerate and review vercel.json before deployment.')
    rewrites = {rule['source']: rule['destination'] for rule in config['rewrites']}
    if any(rewrites.get(route) != '/index.html' for route in ('/app', '/console', '/login', '/signup', '/dashboard')):
        raise ValueError('Exact workspace, login, signup and dashboard SPA rewrites are required.')
    def pins(path):
        return sorted(line.strip() for line in path.read_text().splitlines()
                      if line.strip() and not line.lstrip().startswith('#'))
    if pins(root / 'requirements.txt') != pins(root / 'backend/requirements.lock'):
        raise ValueError('Deployment requirements differ from the backend lock pins.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--supabase-origin', default=os.environ.get('SUPABASE_URL', ''))
    parser.add_argument('--write', action='store_true', help='Regenerate the static CSP before reviewing/committing it.')
    args = parser.parse_args()
    try:
        check(ROOT, args.supabase_origin, args.write)
    except (KeyError, ValueError, OSError) as error:
        raise SystemExit(str(error)) from None
    print('Local deployment checks passed: CSP origin, SPA roots and dependency pins.')


if __name__ == '__main__':
    main()
