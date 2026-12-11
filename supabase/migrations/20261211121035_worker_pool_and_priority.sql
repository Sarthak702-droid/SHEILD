SET LOCAL search_path=shield,extensions,public;
ALTER TABLE worker_trigger_state ADD COLUMN lease_token uuid;
ALTER TABLE worker_trigger_state ADD COLUMN lease_until timestamptz;
ALTER TABLE media_assets ADD COLUMN validated_at timestamptz;
UPDATE media_assets SET validated_at=created_at WHERE state IN ('ready','rejected');
CREATE INDEX media_validation_drift ON media_assets(tenant_id,report_id,validated_at);
