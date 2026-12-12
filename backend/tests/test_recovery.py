"""Recovery validation with synthetic archives; no hosted connections or secrets."""
import hashlib
import io
import json
import shutil
import tarfile
import pytest
from scripts import supabase_backup as recovery


def archive(tmp_path,monkeypatch,missing=False,traversal=False,legacy=False,prior_corrections=False,bad_hash=False):
    monkeypatch.setattr(recovery,'crypt',lambda source,destination,key,decrypt=False:shutil.copyfile(source,destination))
    hashes=recovery.schema_hashes()
    if legacy:hashes={name:digest for name,digest in hashes.items() if not name.endswith(('_role_access.sql', '_admin_p1.sql', '_remaining_product.sql', '_geofencing.sql', '_review_extension_indexes.sql', '_worker_trigger_replay_guard.sql', '_private_export_expiry_cleanup.sql', '_device_lifecycle.sql', '_authorization_scope_lock.sql', '_tenant_identity_scope.sql', '_tenant_identity_enforcement.sql', '_configuration_governance.sql', '_worker_pool_and_priority.sql', '_committed_report_sync.sql', '_audited_location_corrections.sql', '_schema_hygiene.sql', '_information_requests.sql', '_public_signup.sql', '_geofence_governance.sql', '_case_links_canonical_unique.sql', '_security_hardening.sql', '_admin_onboarding.sql', '_telemetry.sql', '_sensor_devices.sql', '_maintenance_results.sql', '_local_google_signin.sql', '_sensor_maintenance_rbac.sql'))}
    if prior_corrections:hashes={name:digest for name,digest in hashes.items() if not name.endswith('_audited_location_corrections.sql')}
    if bad_hash:hashes[next(iter(hashes))]='0'*64
    tables=recovery.archive_tables({'schema_hashes':hashes})
    payload={f'tables/{name}.jsonl':b'' for name in tables}
    original=b'synthetic-original';derivative=b'synthetic-derivative'
    payload['tables/media_assets.jsonl']=(json.dumps({'state':'ready','object_key':'fixture.png','derivative_key':'fixture.jpg','sha256':hashlib.sha256(original).hexdigest()})+'\n').encode()
    payload['objects/fixture.png']=original;payload['objects/fixture.jpg']=derivative
    if missing:del payload['objects/fixture.png']
    if traversal:payload['../outside']=b'not allowed'
    manifest={'format':1,'schema_hashes':hashes,'counts':{name:int(name=='media_assets') for name in tables},'files':{name:hashlib.sha256(data).hexdigest() for name,data in payload.items()}}
    payload['manifest.json']=json.dumps(manifest).encode()
    path=tmp_path/'fixture.tar'
    with tarfile.open(path,'w') as out:
        for name,data in payload.items():
            member=tarfile.TarInfo(name);member.size=len(data);out.addfile(member,io.BytesIO(data))
    return path


def test_recovery_requires_every_referenced_original(tmp_path,monkeypatch):
    path=archive(tmp_path,monkeypatch,missing=True)
    with pytest.raises(ValueError,match='Referenced evidence missing'):
        recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)


def test_recovery_refuses_path_traversal(tmp_path,monkeypatch):
    path=archive(tmp_path,monkeypatch,traversal=True)
    with pytest.raises(ValueError,match='Unsafe recovery archive entry'):
        recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)
    assert not (tmp_path/'outside').exists()


def test_recovery_checks_every_original_digest(tmp_path,monkeypatch):
    path=archive(tmp_path,monkeypatch)
    manifest=recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)
    assert len([name for name in manifest['files'] if name.startswith('objects/')])==2


def test_recovery_key_refuses_group_readable_or_symlink(tmp_path):
    key=tmp_path/'key';key.write_bytes(b'x'*48);key.chmod(0o640)
    with pytest.raises(ValueError,match='owner-only'):recovery.private_key(key)
    key.chmod(0o600);link=tmp_path/'link';link.symlink_to(key)
    with pytest.raises(ValueError,match='owner-only'):recovery.private_key(link)


def test_recovery_keeps_membership_audit_in_new_archives_and_supports_prior_schema():
    hashes=recovery.schema_hashes()
    current={'schema_hashes':hashes}
    assert 'membership_changes' in recovery.archive_tables(current)
    assert 'sensitive_places' in recovery.archive_tables(current)
    previous={'schema_hashes':{name:digest for name,digest in hashes.items() if not name.endswith(('_role_access.sql', '_admin_p1.sql', '_remaining_product.sql', '_geofencing.sql', '_review_extension_indexes.sql', '_worker_trigger_replay_guard.sql', '_private_export_expiry_cleanup.sql', '_device_lifecycle.sql', '_authorization_scope_lock.sql', '_tenant_identity_scope.sql', '_tenant_identity_enforcement.sql', '_configuration_governance.sql', '_worker_pool_and_priority.sql', '_committed_report_sync.sql', '_audited_location_corrections.sql', '_schema_hygiene.sql', '_information_requests.sql', '_public_signup.sql', '_geofence_governance.sql', '_case_links_canonical_unique.sql', '_security_hardening.sql', '_admin_onboarding.sql', '_telemetry.sql', '_sensor_devices.sql', '_maintenance_results.sql', '_local_google_signin.sql', '_sensor_maintenance_rbac.sql'))}}
    assert 'membership_changes' not in recovery.archive_tables(previous)
    assert 'sensitive_places' not in recovery.archive_tables(previous)
    assert len(recovery.archive_tables(current))==len(recovery.archive_tables(previous))+24


def test_recovery_unpacks_archives_from_before_membership_history(tmp_path,monkeypatch):
    path=archive(tmp_path,monkeypatch,legacy=True)
    manifest=recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)
    assert 'membership_changes' not in manifest['counts']
    assert 'sensitive_places' not in manifest['counts']
    assert (tmp_path/'unpacked/tables/media_assets.jsonl').is_file()


def test_missing_recovery_key_is_never_created_implicitly(tmp_path):
    key=tmp_path/'missing.key'
    with pytest.raises(ValueError,match='Existing recovery key'):recovery.private_key(key)
    assert not key.exists()
    recovery.init_key(key)
    assert len(recovery.private_key(key))>=32
    assert key.stat().st_mode & 0o077 == 0
    with pytest.raises(FileExistsError):recovery.init_key(key)


def test_unsigned_recovery_requires_explicit_exception(tmp_path,monkeypatch):
    path=archive(tmp_path,monkeypatch)
    with pytest.raises(ValueError,match='Unsigned legacy'):recovery.unpack(path,tmp_path/'refused',b'fixture')


def test_signed_manifest_roundtrip_and_tamper_rejection(tmp_path,monkeypatch):
    import os
    import subprocess
    if not shutil.which('gpg') or not shutil.which('gpgv'):pytest.skip('Local GPG tools required')
    home=tmp_path/'gnupg';home.mkdir(mode=0o700)
    monkeypatch.setenv('GNUPGHOME',str(home))
    subprocess.run(['gpg','--batch','--pinentry-mode','loopback','--passphrase','','--quick-generate-key','SHIELD synthetic signing fixture','ed25519','sign','0'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    listing=subprocess.run(['gpg','--batch','--with-colons','--list-keys'],check=True,capture_output=True,text=True)
    fingerprint=next(line.split(':')[9] for line in listing.stdout.splitlines() if line.startswith('fpr:'))
    public=tmp_path/'trusted.gpg'
    public.write_bytes(subprocess.run(['gpg','--batch','--export',fingerprint],check=True,capture_output=True).stdout)
    public.chmod(0o600)
    legacy=archive(tmp_path,monkeypatch)
    recovery.unpack(legacy,tmp_path/'source',b'fixture',allow_unsigned=True)
    signed=tmp_path/'signed.gpg'
    recovery.package(tmp_path/'source',signed,b'fixture',fingerprint)
    manifest=recovery.unpack(signed,tmp_path/'verified',b'fixture',trusted_keyring=public)
    assert manifest['format']==1
    source=tmp_path/'source'
    with pytest.raises(ValueError,match='modified'):
        recovery.verify_manifest((source/'manifest.json').read_bytes()+b' ',(source/'manifest.sig').read_bytes(),public,tmp_path)


@pytest.mark.parametrize('bad_hash',[False,True])
def test_recovery_accepts_previous_information_schema_only_with_exact_hashes(tmp_path,monkeypatch,bad_hash):
    path=archive(tmp_path,monkeypatch,prior_corrections=True,bad_hash=bad_hash)
    if bad_hash:
        with pytest.raises(ValueError,match='Recovery schema/version'):
            recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)
    else:
        manifest=recovery.unpack(path,tmp_path/'unpacked',b'fixture',allow_unsigned=True)
        assert 'information_requests' in manifest['counts']
        assert 'location_corrections' not in manifest['counts']
