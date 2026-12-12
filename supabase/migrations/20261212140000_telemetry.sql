SET LOCAL search_path=shield,extensions,public;
-- Latest virtual road readings and durable, deduplicated dust-spike incidents.
CREATE TABLE telemetry_roads (
 tenant_id uuid NOT NULL, site_id uuid NOT NULL, road_id text NOT NULL,
 payload jsonb NOT NULL, sampled_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(), high boolean NOT NULL,
 PRIMARY KEY(tenant_id,site_id,road_id),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id)
);
CREATE TABLE telemetry_incidents (
 tenant_id uuid NOT NULL, site_id uuid NOT NULL, case_id uuid PRIMARY KEY,
 road_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 alert_status text NOT NULL DEFAULT 'pending' CHECK(alert_status IN ('pending','sending','sent','failed','not_configured')),
 FOREIGN KEY(tenant_id,site_id,case_id) REFERENCES cases(tenant_id,site_id,id)
);
CREATE INDEX ON telemetry_incidents(tenant_id,site_id,road_id,created_at DESC);
ALTER TABLE telemetry_roads ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_roads FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON telemetry_roads USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE telemetry_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_incidents FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON telemetry_incidents USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
  GRANT SELECT,INSERT,UPDATE ON telemetry_roads,telemetry_incidents TO shield_app;
 END IF;
END $$;
