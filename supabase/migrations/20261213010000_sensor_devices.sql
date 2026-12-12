SET LOCAL search_path=shield,extensions,public;
ALTER TABLE memberships DROP CONSTRAINT memberships_role_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK(role IN ('reporter','inspector','contractor','reviewer','tenant_admin','hardware_partner'));
ALTER TABLE invitations DROP CONSTRAINT invitations_role_check;
ALTER TABLE invitations ADD CONSTRAINT invitations_role_check CHECK(role IN ('reporter','inspector','contractor','reviewer','tenant_admin','hardware_partner'));
ALTER TABLE membership_changes DROP CONSTRAINT membership_changes_role_check;
ALTER TABLE membership_changes ADD CONSTRAINT membership_changes_role_check CHECK(role IN ('reporter','inspector','contractor','reviewer','tenant_admin','hardware_partner'));
ALTER TABLE tasks DROP CONSTRAINT tasks_kind_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_kind_check CHECK(kind IN ('inspection','mitigation','maintenance'));
CREATE TABLE sensor_devices(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,name text NOT NULL,
 key_hash text NOT NULL UNIQUE,reporter_id uuid NOT NULL,active boolean NOT NULL DEFAULT true,
 source text NOT NULL CHECK(source IN ('virtual_open_meteo','physical_sensor')),
 UNIQUE(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),
 FOREIGN KEY(tenant_id,reporter_id) REFERENCES users(tenant_id,id)
);
CREATE TABLE sensor_readings(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,device_id uuid NOT NULL,
 location geography(Point,4326) NOT NULL,pm25 double precision NOT NULL CHECK(pm25>=0 AND pm25<=10000),
 pm10 double precision NOT NULL CHECK(pm10>=0 AND pm10<=10000),
 status text NOT NULL CHECK(status IN ('ok','dust_spike','fouled_sensor')),
 recorded_at timestamptz NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),
 source_time timestamptz,simulated_event text CHECK(simulated_event IN ('spike','clog')),
 payload_hash text NOT NULL,UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,device_id) REFERENCES sensor_devices(tenant_id,site_id,id)
);
CREATE INDEX sensor_device_recent ON sensor_readings(tenant_id,site_id,device_id,recorded_at DESC);
CREATE INDEX sensor_reading_location ON sensor_readings USING gist(location);
CREATE TABLE sensor_events(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,device_id uuid NOT NULL,
 reading_id uuid NOT NULL,case_id uuid NOT NULL,task_id uuid,
 kind text NOT NULL CHECK(kind IN ('dust_spike','fouled_sensor')),
 created_at timestamptz NOT NULL DEFAULT now(),
 alert_status text NOT NULL DEFAULT 'pending' CHECK(alert_status IN ('pending','sending','sent','failed','not_configured')),
 UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,device_id) REFERENCES sensor_devices(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,reading_id) REFERENCES sensor_readings(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,case_id) REFERENCES cases(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,task_id) REFERENCES tasks(tenant_id,id)
);
CREATE INDEX sensor_event_recent ON sensor_events(tenant_id,site_id,device_id,created_at DESC);
ALTER TABLE sensor_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sensor_devices USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE sensor_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_readings FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sensor_readings USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE sensor_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_events FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sensor_events USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE FUNCTION sensor_device_identity(device_key_hash text)
RETURNS TABLE(id uuid,tenant_id uuid,site_id uuid,reporter_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp SET row_security=off AS $$
 SELECT id,tenant_id,site_id,reporter_id FROM shield.sensor_devices WHERE key_hash=device_key_hash AND active
$$;
REVOKE ALL ON FUNCTION sensor_device_identity(text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
  GRANT SELECT,INSERT,UPDATE ON sensor_devices,sensor_events TO shield_app;
  GRANT SELECT,INSERT ON sensor_readings TO shield_app;
  GRANT EXECUTE ON FUNCTION sensor_device_identity(text) TO shield_app;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_worker') THEN
  GRANT SELECT,UPDATE ON sensor_events TO shield_worker;
  GRANT SELECT ON sensor_devices TO shield_worker;
 END IF;
END $$;
