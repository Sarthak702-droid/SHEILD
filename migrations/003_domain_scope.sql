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

CREATE FUNCTION enforce_media_task_scope() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE FUNCTION enforce_evidence_result_scope() RETURNS trigger LANGUAGE plpgsql AS $$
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
