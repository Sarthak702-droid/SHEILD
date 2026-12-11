"""Reviewed local setup command: publish the optional M1 review aids for the fictional demo site.

Enables priority_rules, related_observations and observation_map on "Demo corridor A" through the
same versioned proposal + publication + audit records the owner workflow writes. visual_cue_ai stays
off (no evaluated model). Loopback databases only; hosted sites must use /console/settings.
Run: set -a; . .runtime/env; set +a; .venv/bin/python scripts/enable_demo_features.py [--disable]
"""
import argparse,json,os,sys,uuid
from copy import deepcopy
from urllib.parse import urlsplit
import psycopg
from psycopg.types.json import Jsonb

sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.app.configuration import DEFAULT  # noqa: E402
from backend.app.models import SiteConfiguration  # noqa: E402

SITE=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/Demo corridor A')
ACTOR=uuid.uuid5(uuid.NAMESPACE_URL,'shield-demo/admin')
REVIEW_AIDS=('priority_rules','related_observations','observation_map')


def main():
    parser=argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--disable',action='store_true',help='Publish a revision with the review aids turned off again.')
    args=parser.parse_args()
    dsn=os.environ['ADMIN_DATABASE_URL']
    if urlsplit(dsn).hostname not in ('127.0.0.1','localhost','::1'):
        raise SystemExit('Refusing a non-loopback database. Use /console/settings with the site owner for hosted sites.')
    with psycopg.connect(dsn) as c:
        site=c.execute('SELECT tenant_id,name FROM sites WHERE id=%s',(SITE,)).fetchone()
        if not site:raise SystemExit('Demo corridor A is not seeded. Run scripts/setup.py --seed-demo first.')
        tenant=site[0]
        c.execute("SELECT set_config('app.tenant_id',%s,true)",(str(tenant),))
        c.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('config:'+str(SITE),))
        if not c.execute('SELECT 1 FROM users WHERE id=%s AND tenant_id=%s AND active',(ACTOR,tenant)).fetchone():
            raise SystemExit('Seeded demo administrator is missing. Run scripts/setup.py --seed-demo first.')
        current=c.execute('SELECT max(version) FROM site_config_publications WHERE site_id=%s',(SITE,)).fetchone()[0] or 1
        if current==1:config=deepcopy(DEFAULT)
        else:config=c.execute('SELECT configuration FROM site_config_versions WHERE site_id=%s AND version=%s',(SITE,current)).fetchone()[0]
        wanted=not args.disable
        features={**config.get('features',{}),**{name:wanted for name in REVIEW_AIDS},'visual_cue_ai':False}
        if config.get('features')==features:
            print(f'{site[1]}: revision {current} already has review aids {"on" if wanted else "off"}; nothing published.')
            return
        config={**config,'features':features}
        SiteConfiguration.model_validate(config)
        version=c.execute('SELECT GREATEST(COALESCE(max(version),1)+1,2) FROM site_config_versions WHERE site_id=%s',(SITE,)).fetchone()[0]
        reason=('Local demo setup command: '+('enable' if wanted else 'disable')+' priority rules, related observations and observation map. Visual cues stay off.')
        c.execute('INSERT INTO site_config_versions(tenant_id,site_id,version,base_version,configuration,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s,%s)',(tenant,SITE,version,current,Jsonb(config),ACTOR,reason))
        c.execute('INSERT INTO site_config_publications(tenant_id,site_id,version,prior_version,actor_id,reason) VALUES(%s,%s,%s,%s,%s,%s)',(tenant,SITE,version,current,ACTOR,reason))
        for action in ('configuration_proposed','configuration_published'):
            c.execute('INSERT INTO audit_events(id,tenant_id,actor_id,action,resource_id,request_id) VALUES(%s,%s,%s,%s,%s,%s)',(uuid.uuid4(),tenant,ACTOR,action,SITE,uuid.uuid4()))
        print(f'{site[1]}: published revision {version} (from {current}) with features {json.dumps(features,sort_keys=True)}.')


if __name__=='__main__':main()
