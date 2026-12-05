-- New/empty Supabase project only. Existing SHIELD data is copied separately.
-- The application schema is deliberately excluded from the browser Data API.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE SCHEMA shield;
REVOKE ALL ON SCHEMA shield FROM PUBLIC,anon,authenticated;
SET LOCAL search_path=shield,extensions,public;
CREATE ROLE shield_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE shield_worker NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;

-- Source: migrations/001_core.sql

CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, installed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE tenants(id uuid PRIMARY KEY,name text NOT NULL);
CREATE TABLE sites(id uuid PRIMARY KEY,tenant_id uuid NOT NULL REFERENCES tenants(id),name text NOT NULL,active boolean NOT NULL DEFAULT true,UNIQUE(tenant_id,id));
CREATE TABLE users(id uuid PRIMARY KEY,tenant_id uuid NOT NULL REFERENCES tenants(id),identifier text UNIQUE NOT NULL,display_name text NOT NULL,password_hash text NOT NULL,active boolean NOT NULL DEFAULT true,UNIQUE(tenant_id,id));
CREATE TABLE memberships(tenant_id uuid NOT NULL,user_id uuid NOT NULL,site_id uuid NOT NULL,role text NOT NULL CHECK(role IN ('reporter','inspector','contractor','reviewer','tenant_admin')),active boolean NOT NULL DEFAULT true,PRIMARY KEY(user_id,site_id,role),FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id),FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id));
CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id),csrf text NOT NULL,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE login_attempts(key_hash text NOT NULL,occurred_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON login_attempts(key_hash,occurred_at);
CREATE TABLE devices(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,user_id uuid NOT NULL,revoked_at timestamptz,FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id),UNIQUE(tenant_id,id));
CREATE TABLE reports(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,reporter_id uuid NOT NULL,client_report_id uuid NOT NULL,payload_hash text NOT NULL,category text NOT NULL CHECK(category IN ('dust_event','road_condition','other')),description text NOT NULL DEFAULT '',landmark_text text NOT NULL DEFAULT '',location geography(Point,4326),location_source text NOT NULL CHECK(location_source IN ('device_gps','manual_pin','landmark')),accuracy_m real CHECK(accuracy_m>=0),observed_at timestamptz NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),schema_version integer NOT NULL,privacy_notice_version text NOT NULL,version integer NOT NULL DEFAULT 1,UNIQUE(tenant_id,id),UNIQUE(tenant_id,client_report_id),FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),FOREIGN KEY(tenant_id,reporter_id) REFERENCES users(tenant_id,id),CHECK(location IS NOT NULL OR length(trim(landmark_text))>0));
CREATE INDEX reports_geo ON reports USING gist(location);
CREATE TABLE cases(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,primary_report_id uuid NOT NULL,status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','under_review','assigned','inspected','mitigation_pending','closure_review','closed','unsupported')),version integer NOT NULL DEFAULT 1,visual_relevance text,disposition text,proof_actor_id uuid,closure_outcome text,UNIQUE(tenant_id,id),UNIQUE(tenant_id,primary_report_id),FOREIGN KEY(tenant_id,primary_report_id) REFERENCES reports(tenant_id,id),FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id));
CREATE INDEX ON cases(tenant_id,site_id,status,id);
CREATE TABLE tasks(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,case_id uuid NOT NULL,assignee_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('inspection','mitigation')),status text NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_progress','submitted','accepted','blocked','rework')),version integer NOT NULL DEFAULT 1,due_at timestamptz NOT NULL,instructions text NOT NULL,action_type text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(tenant_id,id),FOREIGN KEY(tenant_id,case_id) REFERENCES cases(tenant_id,id),FOREIGN KEY(tenant_id,assignee_id) REFERENCES users(tenant_id,id),FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id));
CREATE INDEX ON tasks(tenant_id,assignee_id,status,due_at,id);
CREATE TABLE results(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,case_id uuid NOT NULL,task_id uuid NOT NULL,actor_id uuid NOT NULL,kind text NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(tenant_id,id),FOREIGN KEY(tenant_id,task_id) REFERENCES tasks(tenant_id,id),FOREIGN KEY(tenant_id,case_id) REFERENCES cases(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id));
CREATE TABLE media_assets(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,report_id uuid NOT NULL,client_media_id uuid NOT NULL,uploader_id uuid NOT NULL,purpose text NOT NULL CHECK(purpose IN ('source','inspection_evidence','action_evidence')),task_id uuid,state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','uploading','quarantined','ready','rejected','expired')),mime text NOT NULL,size_bytes bigint NOT NULL CHECK(size_bytes>0 AND size_bytes<=5242880),claimed_sha256 text,sha256 text,object_key text,derivative_key text,rejection_reason text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(tenant_id,id),UNIQUE(tenant_id,client_media_id),FOREIGN KEY(tenant_id,report_id) REFERENCES reports(tenant_id,id),FOREIGN KEY(tenant_id,task_id) REFERENCES tasks(tenant_id,id),FOREIGN KEY(tenant_id,uploader_id) REFERENCES users(tenant_id,id),CHECK((purpose='source' AND task_id IS NULL) OR (purpose<>'source' AND task_id IS NOT NULL)));
CREATE TABLE evidence_links(tenant_id uuid NOT NULL,result_id uuid NOT NULL,media_id uuid NOT NULL,PRIMARY KEY(result_id,media_id),FOREIGN KEY(tenant_id,result_id) REFERENCES results(tenant_id,id),FOREIGN KEY(tenant_id,media_id) REFERENCES media_assets(tenant_id,id));
CREATE TABLE case_events(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,case_id uuid NOT NULL,actor_id uuid NOT NULL,event_type text NOT NULL,payload jsonb NOT NULL,version integer NOT NULL,occurred_at timestamptz NOT NULL DEFAULT now(),UNIQUE(case_id,version),FOREIGN KEY(tenant_id,case_id) REFERENCES cases(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id));
CREATE TABLE audit_events(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,actor_id uuid NOT NULL,action text NOT NULL,resource_id uuid,request_id text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sync_operations(tenant_id uuid NOT NULL,actor_id uuid NOT NULL,route text NOT NULL,operation_id uuid NOT NULL,payload_hash text NOT NULL,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,actor_id,route,operation_id));
CREATE TABLE jobs(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,media_id uuid NOT NULL,kind text NOT NULL,status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now(),locked_until timestamptz,lease_token uuid,last_error_code text,dedupe_key text NOT NULL,UNIQUE(tenant_id,dedupe_key),FOREIGN KEY(tenant_id,media_id) REFERENCES media_assets(tenant_id,id));
CREATE INDEX ON jobs(status,available_at);
CREATE TABLE change_log(id bigserial PRIMARY KEY,tenant_id uuid NOT NULL,entity_id uuid NOT NULL,kind text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
-- M0 uses bounded full refresh, never this allocation sequence as a commit-order cursor.


-- Source: migrations/002_login_attempts.sql
ALTER TABLE login_attempts ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE login_attempts ADD PRIMARY KEY(id);
ALTER TABLE login_attempts ADD COLUMN successful boolean NOT NULL DEFAULT false;


-- Source: migrations/003_domain_scope.sql
-- Preserve site/case boundaries even when a caller bypasses the HTTP handlers.
ALTER TABLE reports ADD CONSTRAINT reports_site_identity UNIQUE(tenant_id,site_id,id);
ALTER TABLE cases ADD CONSTRAINT cases_site_identity UNIQUE(tenant_id,site_id,id);
ALTER TABLE cases ADD CONSTRAINT cases_report_site_fk FOREIGN KEY(tenant_id,site_id,primary_report_id) REFERENCES reports(tenant_id,site_id,id);
ALTER TABLE cases ADD CONSTRAINT cases_proof_actor_fk FOREIGN KEY(tenant_id,proof_actor_id) REFERENCES users(tenant_id,id);
ALTER TABLE tasks ADD CONSTRAINT tasks_case_site_fk FOREIGN KEY(tenant_id,site_id,case_id) REFERENCES cases(tenant_id,site_id,id);
ALTER TABLE tasks ADD CONSTRAINT tasks_case_identity UNIQUE(tenant_id,case_id,id);
ALTER TABLE results ADD CONSTRAINT results_task_case_fk FOREIGN KEY(tenant_id,case_id,task_id) REFERENCES tasks(tenant_id,case_id,id);
ALTER TABLE audit_events ADD CONSTRAINT audit_actor_fk FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id);
ALTER TABLE sync_operations ADD CONSTRAINT sync_actor_fk FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id);

CREATE FUNCTION enforce_media_task_scope() RETURNS trigger LANGUAGE plpgsql SET search_path=shield,extensions AS $$
BEGIN
 IF NEW.task_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks t JOIN cases c ON c.tenant_id=t.tenant_id AND c.id=t.case_id
  WHERE t.tenant_id=NEW.tenant_id AND t.id=NEW.task_id AND c.primary_report_id=NEW.report_id
   AND ((t.kind='inspection' AND NEW.purpose='inspection_evidence') OR (t.kind='mitigation' AND NEW.purpose='action_evidence'))
 ) THEN
  RAISE EXCEPTION 'Evidence must belong to the matching report and task kind' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER media_task_scope BEFORE INSERT OR UPDATE ON media_assets FOR EACH ROW EXECUTE FUNCTION enforce_media_task_scope();

CREATE FUNCTION enforce_evidence_result_scope() RETURNS trigger LANGUAGE plpgsql SET search_path=shield,extensions AS $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM results r JOIN media_assets m ON m.tenant_id=r.tenant_id AND m.task_id=r.task_id
  WHERE r.tenant_id=NEW.tenant_id AND r.id=NEW.result_id AND m.id=NEW.media_id
 ) THEN
  RAISE EXCEPTION 'Evidence must belong to the result task' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER evidence_result_scope BEFORE INSERT OR UPDATE ON evidence_links FOR EACH ROW EXECUTE FUNCTION enforce_evidence_result_scope();


-- Source: migrations/20261204104543_auth_identity_binding.sql
ALTER TABLE users ADD COLUMN auth_user_id uuid UNIQUE;


ALTER TABLE users ADD CONSTRAINT users_supabase_identity_fk FOREIGN KEY(auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
GRANT USAGE ON SCHEMA shield,extensions TO shield_app,shield_worker;
REVOKE ALL ON ALL TABLES IN SCHEMA shield FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA shield FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA shield FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA shield TO shield_app,shield_worker;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA shield TO shield_app,shield_worker;
GRANT SELECT ON users,memberships,tenants,sites TO shield_app;
GRANT SELECT,INSERT,UPDATE ON devices,cases,tasks,media_assets,jobs TO shield_app;
GRANT SELECT,INSERT ON reports,results,evidence_links,case_events,audit_events,sync_operations,change_log TO shield_app;
GRANT SELECT ON tenants,tasks,cases TO shield_worker;
GRANT SELECT,UPDATE ON media_assets,jobs TO shield_worker;
-- Supabase owns Auth tables and enables RLS on them. A boolean-only helper,
-- owned by the migration administrator, is the narrowly scoped bridge.
-- It is private, callable only by the server role, and bound to verified JWT subject.
CREATE FUNCTION shield.identity_session_active(expected_user uuid,expected_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $$
 SELECT expected_user IS NOT NULL AND expected_user=auth.uid() AND EXISTS(
  SELECT 1 FROM auth.sessions s JOIN auth.users a ON a.id=s.user_id
  WHERE s.id=expected_session AND s.user_id=expected_user
   AND (s.not_after IS NULL OR s.not_after>now())
   AND (a.banned_until IS NULL OR a.banned_until<now()) AND a.deleted_at IS NULL
 );
$$;
REVOKE ALL ON FUNCTION shield.identity_session_active(uuid,uuid) FROM PUBLIC,anon,authenticated,shield_worker;
GRANT EXECUTE ON FUNCTION shield.identity_session_active(uuid,uuid) TO shield_app;
ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE sites FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sites TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON devices TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON reports TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE cases FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON cases TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON tasks TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE results ENABLE ROW LEVEL SECURITY;
ALTER TABLE results FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON results TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON media_assets TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_links FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON evidence_links TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE case_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_events FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON case_events TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON audit_events TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sync_operations TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON jobs TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_log FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON change_log TO shield_app,shield_worker USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts FORCE ROW LEVEL SECURITY;
CREATE POLICY server_identity_read ON users FOR SELECT TO shield_app USING(true);
CREATE POLICY server_membership_read ON memberships FOR SELECT TO shield_app USING(true);
CREATE POLICY server_tenant_read ON tenants FOR SELECT TO shield_app,shield_worker USING(true);
-- Defaults deny new browser access, including future objects created by the migration owner.
ALTER DEFAULT PRIVILEGES IN SCHEMA shield REVOKE ALL ON TABLES FROM PUBLIC,anon,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA shield REVOKE ALL ON SEQUENCES FROM PUBLIC,anon,authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA shield REVOKE ALL ON FUNCTIONS FROM PUBLIC,anon,authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('shield-evidence','shield-evidence',false,5242880,ARRAY['image/jpeg','image/png']);
-- No anon/authenticated object policies: all transfers pass SHIELD authorization first.
