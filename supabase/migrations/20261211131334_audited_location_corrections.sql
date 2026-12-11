SET LOCAL search_path=shield,extensions,public;
ALTER TABLE cases ADD CONSTRAINT cases_primary_report_binding UNIQUE(tenant_id,id,primary_report_id);
CREATE TABLE location_corrections(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,site_id uuid NOT NULL,case_id uuid NOT NULL,report_id uuid NOT NULL,actor_id uuid NOT NULL,
 case_version integer NOT NULL CHECK(case_version>0),corrected_location geography(Point,4326) NOT NULL,
 corrected_accuracy_m double precision CHECK(corrected_accuracy_m IS NULL OR corrected_accuracy_m BETWEEN 0 AND 100000),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(case_id,case_version),FOREIGN KEY(tenant_id,site_id,case_id) REFERENCES cases(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,case_id,report_id) REFERENCES cases(tenant_id,id,primary_report_id),FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
);
ALTER TABLE location_corrections ENABLE ROW LEVEL SECURITY;ALTER TABLE location_corrections FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON location_corrections USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE INDEX location_corrections_report ON location_corrections(tenant_id,report_id,case_version DESC);
CREATE INDEX location_corrections_scope ON location_corrections(tenant_id,site_id,case_id);
CREATE INDEX location_corrections_actor ON location_corrections(tenant_id,actor_id);
-- Keep uncorrected geography as a separate branch so spatial predicates can use
-- its original GiST index. Original source facts are never updated.
CREATE VIEW effective_report_locations WITH(security_invoker=true) AS
 SELECT r.id,r.tenant_id,r.site_id,r.reporter_id,r.observed_at,r.received_at,r.landmark_text,r.location,r.accuracy_m,NULL::uuid AS correction_id
 FROM reports r WHERE NOT EXISTS(SELECT 1 FROM location_corrections l WHERE l.tenant_id=r.tenant_id AND l.report_id=r.id)
 UNION ALL
 SELECT r.id,r.tenant_id,r.site_id,r.reporter_id,r.observed_at,r.received_at,r.landmark_text,l.corrected_location,l.corrected_accuracy_m,l.id
 FROM reports r JOIN LATERAL(SELECT l.* FROM location_corrections l WHERE l.tenant_id=r.tenant_id AND l.report_id=r.id ORDER BY l.case_version DESC LIMIT 1) l ON true;
GRANT SELECT,INSERT ON location_corrections TO shield_app;
GRANT SELECT ON effective_report_locations TO shield_app;
REVOKE ALL ON location_corrections,effective_report_locations FROM PUBLIC,anon,authenticated,shield_worker;
