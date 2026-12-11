SET LOCAL search_path=shield,extensions,public;
-- Reviewer request for more information and the original reporter's in-app reply.
-- The reporter is an invited, signed-in user, so the reply path is reachable inside SHIELD.
ALTER TABLE cases DROP CONSTRAINT IF EXISTS cases_status_check;
ALTER TABLE cases ADD CONSTRAINT cases_status_check CHECK(status IN ('received','under_review','needs_information','assigned','inspected','mitigation_pending','closure_review','closed','unsupported'));
CREATE TABLE IF NOT EXISTS information_requests(
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL,
 site_id uuid NOT NULL,
 case_id uuid NOT NULL,
 question text NOT NULL CHECK(length(btrim(question)) BETWEEN 1 AND 1000),
 asked_by uuid NOT NULL,
 asked_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered','withdrawn')),
 reply text CHECK(reply IS NULL OR length(btrim(reply)) BETWEEN 1 AND 2000),
 replied_by uuid,
 replied_at timestamptz,
 closed_at timestamptz,
 CHECK((status='answered')=(reply IS NOT NULL AND replied_by IS NOT NULL AND replied_at IS NOT NULL)),
 CHECK((status='open')=(closed_at IS NULL)),
 UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,case_id) REFERENCES cases(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,asked_by) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,replied_by) REFERENCES users(tenant_id,id));
CREATE UNIQUE INDEX IF NOT EXISTS information_requests_one_open ON information_requests(case_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS information_requests_case_idx ON information_requests(tenant_id,site_id,case_id,asked_at);
CREATE INDEX IF NOT EXISTS information_requests_asked_by_idx ON information_requests(tenant_id,asked_by);
CREATE INDEX IF NOT EXISTS information_requests_replied_by_idx ON information_requests(tenant_id,replied_by);
ALTER TABLE information_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE information_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scoped ON information_requests;
CREATE POLICY scoped ON information_requests USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
    GRANT SELECT,INSERT ON information_requests TO shield_app;
    GRANT UPDATE(status,reply,replied_by,replied_at,closed_at) ON information_requests TO shield_app;
  END IF;
END $$;
