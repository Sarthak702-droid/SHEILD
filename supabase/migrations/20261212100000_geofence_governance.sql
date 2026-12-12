SET LOCAL search_path=shield,extensions,public;
-- Dual control for geofence data (#39): sensitive places are verified by a
-- configuration owner other than their creator, and boundary changes or removal
-- of verified places are proposals approved by a different configuration owner.
ALTER TABLE sensitive_places ADD COLUMN IF NOT EXISTS verified_by uuid;
-- Reconcile any legacy rows whose flag and timestamp disagree before enforcing the pairing.
UPDATE sensitive_places SET verified_at=created_at WHERE verified AND verified_at IS NULL;
UPDATE sensitive_places SET verified_at=NULL WHERE NOT verified AND verified_at IS NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sensitive_places_verified_by_fkey' AND conrelid='sensitive_places'::regclass) THEN
    ALTER TABLE sensitive_places ADD CONSTRAINT sensitive_places_verified_by_fkey FOREIGN KEY(tenant_id,verified_by) REFERENCES users(tenant_id,id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sensitive_places_verification_check' AND conrelid='sensitive_places'::regclass) THEN
    ALTER TABLE sensitive_places ADD CONSTRAINT sensitive_places_verification_check
      CHECK(verified=(verified_at IS NOT NULL) AND (verified_by IS NULL OR (verified AND verified_by IS DISTINCT FROM actor_id)));
  END IF;
END $$;
-- Legacy and synthetic demo rows may be verified without verified_by, but every
-- later unverified->verified transition must name an independent verifier.
CREATE OR REPLACE FUNCTION sensitive_place_verification_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.verified AND NOT OLD.verified AND NEW.verified_by IS NULL THEN
    RAISE EXCEPTION 'Verifying a sensitive place requires verified_by' USING ERRCODE='check_violation';
  END IF;
  IF OLD.verified_by IS NOT NULL AND NEW.verified_by IS DISTINCT FROM OLD.verified_by THEN
    RAISE EXCEPTION 'A recorded sensitive-place verifier cannot be changed' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sensitive_place_verification_guard ON sensitive_places;
CREATE TRIGGER sensitive_place_verification_guard BEFORE UPDATE OF verified,verified_by ON sensitive_places
  FOR EACH ROW EXECUTE FUNCTION sensitive_place_verification_guard();
REVOKE ALL ON FUNCTION sensitive_place_verification_guard() FROM PUBLIC;
CREATE INDEX IF NOT EXISTS sensitive_places_verified_by_idx ON sensitive_places(tenant_id,verified_by);
CREATE INDEX IF NOT EXISTS sensitive_places_actor_idx ON sensitive_places(tenant_id,actor_id);

CREATE TABLE IF NOT EXISTS geofence_proposals(
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL,
 site_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('set_boundary','remove_place')),
 boundary geography(MultiPolygon,4326),
 buffer_m integer CHECK(buffer_m BETWEEN 0 AND 50000),
 boundary_source text CHECK(boundary_source IS NULL OR length(boundary_source)<=500),
 base_boundary_updated_at timestamptz,
 place_id uuid,
 place_name text CHECK(place_name IS NULL OR length(place_name)<=200),
 actor_id uuid NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text CHECK(decision_reason IS NULL OR length(btrim(decision_reason)) BETWEEN 1 AND 2000),
 CHECK(action<>'set_boundary' OR (buffer_m IS NOT NULL AND boundary_source IS NOT NULL AND place_id IS NULL)),
 CHECK(action<>'remove_place' OR (place_id IS NOT NULL AND boundary IS NULL AND buffer_m IS NULL)),
 CHECK(CASE WHEN status='pending' THEN decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL
            ELSE decided_by IS NOT NULL AND decided_at IS NOT NULL AND decision_reason IS NOT NULL END),
 CHECK(status NOT IN ('approved','rejected') OR decided_by<>actor_id),
 CHECK(status<>'withdrawn' OR decided_by=actor_id),
 UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,decided_by) REFERENCES users(tenant_id,id));
CREATE UNIQUE INDEX IF NOT EXISTS geofence_proposals_one_boundary ON geofence_proposals(site_id) WHERE action='set_boundary' AND status='pending';
CREATE UNIQUE INDEX IF NOT EXISTS geofence_proposals_one_removal ON geofence_proposals(place_id) WHERE action='remove_place' AND status='pending';
CREATE INDEX IF NOT EXISTS geofence_proposals_site_idx ON geofence_proposals(tenant_id,site_id,created_at DESC);
CREATE INDEX IF NOT EXISTS geofence_proposals_actor_idx ON geofence_proposals(tenant_id,actor_id);
CREATE INDEX IF NOT EXISTS geofence_proposals_decided_by_idx ON geofence_proposals(tenant_id,decided_by);
ALTER TABLE geofence_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE geofence_proposals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scoped ON geofence_proposals;
CREATE POLICY scoped ON geofence_proposals USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
    GRANT SELECT,INSERT ON geofence_proposals TO shield_app;
    GRANT UPDATE(status,decided_by,decided_at,decision_reason) ON geofence_proposals TO shield_app;
    -- The application creates places unverified (verification columns are not
    -- insertable) and only the verification columns change afterwards.
    REVOKE INSERT,UPDATE ON sensitive_places FROM shield_app;
    GRANT INSERT(id,tenant_id,site_id,name,kind,location,source,actor_id,created_at) ON sensitive_places TO shield_app;
    GRANT UPDATE(verified,verified_at,verified_by) ON sensitive_places TO shield_app;
  END IF;
END $$;
REVOKE ALL ON geofence_proposals FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON geofence_proposals FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON geofence_proposals FROM authenticated;
  END IF;
END $$;
