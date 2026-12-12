ALTER TABLE invitations ADD COLUMN authorized_by uuid;
ALTER TABLE invitations ADD CONSTRAINT invitations_authorized_by_fkey FOREIGN KEY(tenant_id,authorized_by) REFERENCES users(tenant_id,id);
CREATE INDEX ON invitations(tenant_id,authorized_by);

ALTER TABLE worker_trigger_state ADD COLUMN scheduled_cursor uuid;

ALTER FUNCTION enforce_media_task_scope() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION enforce_evidence_result_scope() SET search_path = pg_catalog, public, pg_temp;
