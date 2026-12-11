SET search_path=shield,extensions,public;
-- Assign order during commit, after domain writes/locks are complete.
-- A tenant counter serializes these deferred actions until commit; allocation ids are never cursors.
CREATE TABLE sync_heads(tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,sequence bigint NOT NULL DEFAULT 0);
ALTER TABLE sync_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_heads FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sync_heads USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid) WITH CHECK(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
ALTER TABLE change_log ADD COLUMN commit_sequence bigint;
CREATE UNIQUE INDEX change_log_commit_order ON change_log(tenant_id,commit_sequence) WHERE commit_sequence IS NOT NULL;
CREATE FUNCTION assign_sync_sequence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp AS $$
DECLARE assigned bigint;
BEGIN
 IF NEW.commit_sequence IS NULL THEN
  INSERT INTO shield.sync_heads AS counter(tenant_id,sequence) VALUES(NEW.tenant_id,1) ON CONFLICT(tenant_id) DO UPDATE SET sequence=counter.sequence+1 RETURNING sequence INTO assigned;
  UPDATE shield.change_log SET commit_sequence=assigned WHERE id=NEW.id AND tenant_id=NEW.tenant_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION assign_sync_sequence() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER committed_sync_sequence AFTER INSERT ON change_log DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assign_sync_sequence();
CREATE FUNCTION media_sync_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp AS $$
BEGIN
 -- Owner restore/transfer is not a domain mutation and copies its saved log separately.
 IF nullif((select current_setting('app.tenant_id',true)),'')::uuid=NEW.tenant_id THEN
  INSERT INTO shield.change_log(tenant_id,entity_id,kind) VALUES(NEW.tenant_id,NEW.report_id,'report_media_changed');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION media_sync_change() FROM PUBLIC;
CREATE TRIGGER media_sync_change AFTER INSERT OR UPDATE OF state,sha256,derivative_key ON media_assets FOR EACH ROW EXECUTE FUNCTION media_sync_change();
GRANT SELECT ON sync_heads TO shield_app;
REVOKE ALL ON sync_heads FROM anon,authenticated,shield_worker;
