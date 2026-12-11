"""One scheduled local capture + restore drill; off-machine transfer remains separate."""
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import subprocess
import sys


def main():
    os.umask(0o077)
    directory=Path(os.environ['SHIELD_BACKUP_DIRECTORY']).resolve()
    key=Path(os.environ['SHIELD_BACKUP_KEY_FILE']).resolve()
    if key.is_relative_to(directory):raise ValueError('Keep the recovery key outside the archive directory.')
    directory.mkdir(mode=0o700,parents=True,exist_ok=True)
    directory.chmod(0o700)
    archive=directory/('shield-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'.gpg')
    # Capture and verify under a name the retention pattern ignores, so a failed or timed-out
    # attempt can never count as one of the retained recovery points.
    pending=archive.with_name('.pending-'+archive.name)
    common=['--archive',str(pending),'--key-file',str(key)]
    try:
        subprocess.run([sys.executable,'-m','scripts.supabase_backup','capture',*common,'--signing-key',os.environ['SHIELD_BACKUP_SIGNING_KEY']],check=True)
        subprocess.run([sys.executable,'-m','scripts.supabase_backup','verify-local',*common,'--trusted-keyring',os.environ['SHIELD_BACKUP_TRUSTED_KEYRING']],check=True)
        os.replace(pending,archive)
    finally:
        pending.unlink(missing_ok=True)
    # Only rotate this job's local archives after a successful new restore drill.
    # Remote retention must be configured at the off-machine destination separately.
    archives=sorted(path for path in directory.iterdir() if re.fullmatch(r'shield-\d{8}T\d{6}Z\.gpg',path.name) and path.is_file() and not path.is_symlink())
    for path in archives[:-12]:path.unlink()
    print('Local signed backup and disposable restore drill completed; local retention is 12 archives. Off-machine transfer is separate.')


if __name__=='__main__':main()
