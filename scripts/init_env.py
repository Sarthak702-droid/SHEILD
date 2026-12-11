"""Generate private local-only configuration; never put live credentials in source or stdout.

Idempotent. An existing file that predates the separate worker credential is upgraded in place:
WORKER_DB_PASSWORD is added and WORKER_DATABASE_URL is rewritten to use it. Run scripts/setup.py
afterwards so the local shield_worker role receives the new password.
"""
import os,re,secrets,sys,tempfile
from pathlib import Path
ENV=Path(__file__).resolve().parents[1]/'.runtime/env'
WORKER_URL=re.compile(r'^(WORKER_DATABASE_URL=postgresql://shield_worker:)[^@\n]*(@.*)$',re.M)

def fresh():
    owner,app,worker=(secrets.token_hex(24) for _ in range(3))
    return (f'SHIELD_DB_PASSWORD={owner}\nAPP_DB_PASSWORD={app}\nWORKER_DB_PASSWORD={worker}\n'
            f'ADMIN_DATABASE_URL=postgresql://shield_owner:{owner}@127.0.0.1:55439/shield\n'
            f'DATABASE_URL=postgresql://shield_app:{app}@127.0.0.1:55439/shield\n'
            f'WORKER_DATABASE_URL=postgresql://shield_worker:{worker}@127.0.0.1:55439/shield\n'
            f'MEDIA_SIGNING_KEY={secrets.token_hex(32)}\nSHIELD_LOCAL_DEMO=1\n')

def upgraded(text):
    """Return text with a distinct worker password, or None when nothing needs changing."""
    if re.search(r'^WORKER_DB_PASSWORD=.+$',text,re.M):return None
    if not WORKER_URL.search(text):raise ValueError('WORKER_DATABASE_URL is not the generated local form; split the worker password manually.')
    worker=secrets.token_hex(24)
    text=WORKER_URL.sub(lambda m:m.group(1)+worker+m.group(2),text,count=1)
    return text.rstrip('\n')+f'\nWORKER_DB_PASSWORD={worker}\n'

def write_private(path,text):
    fd,name=tempfile.mkstemp(prefix='.env-',dir=path.parent)
    try:
        with os.fdopen(fd,'w') as stream:
            stream.write(text);stream.flush();os.fsync(stream.fileno())
        os.chmod(name,0o600);os.replace(name,path)
    except BaseException:
        try:os.unlink(name)
        except OSError:pass
        raise

def ensure(path=ENV):
    path.parent.mkdir(exist_ok=True,mode=0o700)
    if not path.exists():
        write_private(path,fresh());return 'created'
    text=upgraded(path.read_text(encoding='utf-8'))
    if text is None:return 'unchanged'
    write_private(path,text);return 'upgraded'

if __name__=='__main__':
    try:state=ensure()
    except ValueError as error:
        # Customized files keep working through setup.py's legacy fallback; never block the local stack on this.
        print(f'Local configuration not changed: {error}',file=sys.stderr);state='unchanged'
    print({'created':'Local configuration ready in .runtime/env (not printed).',
           'unchanged':'Local configuration already present in .runtime/env (not printed).',
           'upgraded':'Added a distinct local worker database password to .runtime/env (not printed). Run scripts/setup.py to apply it.'}[state])
