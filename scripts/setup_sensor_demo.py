"""Provision two virtual sensors and a hardware partner on the local fictional site only."""
import hashlib
import json
import os
import secrets
import sys
import uuid
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import psycopg
from argon2 import PasswordHasher
from scripts.setup import uid,refuse_unsafe_target


def main():
    dsn=os.environ['ADMIN_DATABASE_URL'];refuse_unsafe_target(dsn,os.environ)
    root=Path(__file__).resolve().parents[1]
    credentials=json.loads((root/'.runtime/demo-accounts.json').read_text())
    devices=[];site=uid('Demo corridor A');tenant=uid('sammarth');partner=uid('hardware_partner')
    with psycopg.connect(dsn) as c:
        c.execute('INSERT INTO users(id,tenant_id,identifier,display_name,password_hash) VALUES(%s,%s,%s,%s,%s) ON CONFLICT(identifier) DO NOTHING',
            (partner,tenant,'hardware_partner@shield.demo','Hardware partner · demo',PasswordHasher().hash(credentials['password'])))
        c.execute("INSERT INTO memberships(tenant_id,user_id,site_id,role) VALUES(%s,%s,%s,'hardware_partner') ON CONFLICT DO NOTHING",(tenant,partner,site))
        c.execute("INSERT INTO hardware_partners(tenant_id,site_id,user_id,amc_active,amc_reference,updated_by) VALUES(%s,%s,%s,true,'SYNTHETIC demo AMC',%s) ON CONFLICT(tenant_id,site_id,user_id) DO UPDATE SET amc_active=true",(tenant,site,partner,uid('admin')))
        for name,lat,lon in [('Joda virtual sensor',22.0225,85.4251),('Barbil virtual sensor',22.116,85.383)]:
            device_id=str(uuid.uuid5(uuid.NAMESPACE_URL,'shield-sensor-demo/'+name));key=secrets.token_urlsafe(32)
            c.execute("INSERT INTO sensor_devices(id,tenant_id,site_id,name,key_hash,reporter_id,source) VALUES(%s,%s,%s,%s,%s,%s,'virtual_open_meteo') ON CONFLICT(id) DO UPDATE SET key_hash=excluded.key_hash,active=true",
                (device_id,tenant,site,name,hashlib.sha256(key.encode()).hexdigest(),uid('reporter')))
            devices.append(dict(name=name,device_id=device_id,device_key=key,latitude=lat,longitude=lon))
    path=root/'.runtime/joda-barbil-devices.json';path.write_text(json.dumps(dict(site_id=site,devices=devices),indent=2));path.chmod(0o600)
    print('Two virtual devices provisioned; keys saved privately to .runtime/joda-barbil-devices.json.')
    print('Maintenance login: hardware_partner@shield.demo (local demo password). Re-running rotates both keys.')

if __name__=='__main__':main()
