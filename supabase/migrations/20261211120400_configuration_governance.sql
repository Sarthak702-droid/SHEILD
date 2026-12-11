SET LOCAL search_path=shield,extensions,public;
ALTER TABLE site_config_owners ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
CREATE TABLE site_config_owner_changes(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,user_id uuid NOT NULL,actor_id uuid NOT NULL,
 active boolean NOT NULL,version integer NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
);
CREATE TABLE site_config_decisions(
 tenant_id uuid NOT NULL,site_id uuid NOT NULL,version integer NOT NULL,actor_id uuid NOT NULL,
 decision text NOT NULL CHECK(decision IN ('rejected','withdrawn')),reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(site_id,version),FOREIGN KEY(tenant_id,site_id,version) REFERENCES site_config_versions(tenant_id,site_id,version),FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
);
ALTER TABLE site_config_owner_changes ENABLE ROW LEVEL SECURITY;ALTER TABLE site_config_owner_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON site_config_owner_changes USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE site_config_decisions ENABLE ROW LEVEL SECURITY;ALTER TABLE site_config_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON site_config_decisions USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE INDEX site_config_owner_changes_actor ON site_config_owner_changes(tenant_id,actor_id);
CREATE INDEX site_config_owner_changes_subject ON site_config_owner_changes(tenant_id,user_id);
CREATE INDEX site_config_owner_changes_site ON site_config_owner_changes(tenant_id,site_id,created_at DESC);
CREATE INDEX site_config_decisions_actor ON site_config_decisions(tenant_id,actor_id);
GRANT SELECT,INSERT ON site_config_owner_changes,site_config_decisions TO shield_app;
GRANT INSERT,UPDATE ON site_config_owners TO shield_app;
REVOKE ALL ON site_config_owner_changes,site_config_decisions FROM PUBLIC,anon,authenticated,shield_worker;
