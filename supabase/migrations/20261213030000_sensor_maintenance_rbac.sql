SET LOCAL search_path=shield,extensions,public;
-- Sensor maintenance has its own tickets and history, outside pollution cases.
ALTER TABLE tasks ADD COLUMN sensor_device_id uuid;
ALTER TABLE tasks ADD CONSTRAINT tasks_site_identity UNIQUE(tenant_id,site_id,id);
ALTER TABLE tasks ADD CONSTRAINT tasks_sensor_fk FOREIGN KEY(tenant_id,site_id,sensor_device_id) REFERENCES sensor_devices(tenant_id,site_id,id);
ALTER TABLE tasks ALTER COLUMN case_id DROP NOT NULL;
ALTER TABLE tasks ALTER COLUMN assignee_id DROP NOT NULL;
CREATE TABLE sensor_maintenance_results(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,task_id uuid NOT NULL,
 actor_id uuid NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,site_id,task_id) REFERENCES tasks(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
);
CREATE TABLE hardware_partners(
 tenant_id uuid NOT NULL,site_id uuid NOT NULL,user_id uuid NOT NULL,
 version integer NOT NULL DEFAULT 1 CHECK(version>=1),amc_active boolean NOT NULL DEFAULT false,amc_reference text NOT NULL DEFAULT '',
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,site_id,user_id),
 CHECK(NOT amc_active OR length(btrim(amc_reference))>0),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),
 FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,updated_by) REFERENCES users(tenant_id,id)
);
INSERT INTO tasks(id,tenant_id,site_id,sensor_device_id,kind,due_at,instructions)
 SELECT id,tenant_id,site_id,device_id,'maintenance',created_at+interval '2 hours','Legacy sensor fault; inspect and clean hardware. No pollution case.'
 FROM sensor_events WHERE kind='fouled_sensor' AND task_id IS NULL;
UPDATE sensor_events SET task_id=id WHERE kind='fouled_sensor' AND task_id IS NULL;
UPDATE tasks t SET sensor_device_id=e.device_id FROM sensor_events e WHERE e.task_id=t.id AND t.kind='maintenance';
-- Preserve orphaned legacy test/history tickets whose original device was already removed.
INSERT INTO sensor_devices(id,tenant_id,site_id,name,key_hash,reporter_id,source,active)
 SELECT t.id,t.tenant_id,t.site_id,'Archived legacy maintenance device','revoked-'||gen_random_uuid()::text,r.reporter_id,'virtual_open_meteo',false
 FROM tasks t JOIN cases c ON c.id=t.case_id JOIN reports r ON r.id=c.primary_report_id
 WHERE t.kind='maintenance' AND t.sensor_device_id IS NULL;
UPDATE tasks SET sensor_device_id=id WHERE kind='maintenance' AND sensor_device_id IS NULL;
INSERT INTO sensor_maintenance_results(id,tenant_id,site_id,task_id,actor_id,payload,created_at)
 SELECT r.id,r.tenant_id,t.site_id,r.task_id,r.actor_id,r.payload,r.created_at FROM results r JOIN tasks t ON t.id=r.task_id WHERE r.kind='maintenance';
DELETE FROM results WHERE kind='maintenance';
-- Preserve legacy fault-case history but remove those entries from active pollution queues.
WITH moved AS (
 UPDATE cases c SET status='unsupported',version=version+1,
 disposition='Sensor fault moved to a standalone maintenance ticket; not pollution evidence.'
 WHERE EXISTS(SELECT 1 FROM sensor_events e WHERE e.case_id=c.id AND e.kind='fouled_sensor')
 RETURNING c.*)
INSERT INTO case_events(id,tenant_id,case_id,actor_id,event_type,payload,version)
 SELECT gen_random_uuid(),c.tenant_id,c.id,r.reporter_id,'sensor_fault_migrated',jsonb_build_object('reason','Standalone sensor maintenance; historical case retained'),c.version
 FROM moved c JOIN reports r ON r.id=c.primary_report_id;
UPDATE tasks SET case_id=NULL WHERE kind='maintenance';
ALTER TABLE tasks ADD CONSTRAINT tasks_maintenance_scope CHECK(
 (kind='maintenance' AND case_id IS NULL AND sensor_device_id IS NOT NULL) OR
 (kind<>'maintenance' AND case_id IS NOT NULL AND sensor_device_id IS NULL AND assignee_id IS NOT NULL));
ALTER TABLE sensor_events ALTER COLUMN case_id DROP NOT NULL;
UPDATE sensor_events SET case_id=NULL WHERE kind='fouled_sensor';
ALTER TABLE sensor_events ADD CONSTRAINT sensor_event_scope CHECK(
 (kind='dust_spike' AND case_id IS NOT NULL) OR (kind='fouled_sensor' AND case_id IS NULL AND task_id IS NOT NULL));
ALTER TABLE sensor_maintenance_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_maintenance_results FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sensor_maintenance_results USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE hardware_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE hardware_partners FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON hardware_partners USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
  GRANT SELECT,INSERT ON sensor_maintenance_results TO shield_app;
  GRANT SELECT,INSERT,UPDATE ON hardware_partners TO shield_app;
 END IF;
END $$;
