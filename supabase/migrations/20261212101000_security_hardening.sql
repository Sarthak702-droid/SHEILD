ALTER TABLE shield.invitations ADD COLUMN authorized_by uuid;
ALTER TABLE shield.invitations ADD CONSTRAINT invitations_authorized_by_fkey FOREIGN KEY(tenant_id,authorized_by) REFERENCES shield.users(tenant_id,id);
CREATE INDEX ON shield.invitations(tenant_id,authorized_by);

ALTER TABLE shield.worker_trigger_state ADD COLUMN scheduled_cursor uuid;

ALTER FUNCTION shield.identity_session_active(uuid, uuid) SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION shield.enforce_media_task_scope() SET search_path = pg_catalog, shield, extensions, pg_temp;
ALTER FUNCTION shield.enforce_evidence_result_scope() SET search_path = pg_catalog, shield, extensions, pg_temp;
