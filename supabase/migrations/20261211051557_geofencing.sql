-- Requires PostgreSQL 15+ (column-list ON DELETE SET NULL; Supabase runs PostgreSQL 15+/17).
SET LOCAL search_path TO shield,extensions,public;

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS boundary geography(MultiPolygon, 4326),
  ADD COLUMN IF NOT EXISTS buffer_m integer NOT NULL DEFAULT 500 CHECK (buffer_m >= 0 AND buffer_m <= 50000),
  ADD COLUMN IF NOT EXISTS boundary_source text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS boundary_updated_at timestamptz;
CREATE INDEX IF NOT EXISTS sites_boundary_geo ON sites USING gist(boundary);

CREATE TABLE IF NOT EXISTS sensitive_places (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  site_id uuid NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('school','clinic','hospital','anganwadi','settlement','water_source','other')),
  location geography(Point, 4326) NOT NULL,
  source text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES users(tenant_id, id)
);
CREATE INDEX IF NOT EXISTS sensitive_places_site_geo ON sensitive_places USING gist(location);
CREATE INDEX IF NOT EXISTS sensitive_places_site_idx ON sensitive_places(tenant_id, site_id);

ALTER TABLE reports
  ADD COLUMN IF NOT EXISTS geofence_status text NOT NULL DEFAULT 'unconfigured' CHECK (geofence_status IN ('inside_site','buffer_zone','outside_site','landmark_only','unconfigured')),
  ADD COLUMN IF NOT EXISTS boundary_distance_m real CHECK (boundary_distance_m >= 0),
  ADD COLUMN IF NOT EXISTS nearest_sensitive_id uuid,
  ADD COLUMN IF NOT EXISTS nearest_sensitive_m real CHECK (nearest_sensitive_m >= 0);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reports_nearest_sensitive_fkey'
      AND conrelid = 'reports'::regclass
  ) THEN
    ALTER TABLE reports
      ADD CONSTRAINT reports_nearest_sensitive_fkey
      FOREIGN KEY (tenant_id, nearest_sensitive_id)
      REFERENCES sensitive_places(tenant_id, id)
      ON DELETE SET NULL (nearest_sensitive_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS reports_nearest_sensitive_idx ON reports(tenant_id, nearest_sensitive_id);

ALTER TABLE results
  ADD COLUMN IF NOT EXISTS visit_location geography(Point, 4326),
  ADD COLUMN IF NOT EXISTS visit_accuracy_m real CHECK (visit_accuracy_m >= 0),
  ADD COLUMN IF NOT EXISTS visit_distance_m real CHECK (visit_distance_m >= 0);

ALTER TABLE sensitive_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensitive_places FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scoped ON sensitive_places;
CREATE POLICY scoped ON sensitive_places
  USING (tenant_id = nullif((select current_setting('app.tenant_id', true)), '')::uuid)
  WITH CHECK (tenant_id = nullif((select current_setting('app.tenant_id', true)), '')::uuid);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shield_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON sensitive_places TO shield_app;
    GRANT UPDATE (boundary, buffer_m, boundary_source, boundary_updated_at) ON sites TO shield_app;
  END IF;
END $$;
REVOKE ALL ON sensitive_places FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON sensitive_places FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON sensitive_places FROM authenticated;
  END IF;
END $$;
