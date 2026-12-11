SET LOCAL search_path=shield,extensions,public;
ALTER TABLE devices ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE devices ADD COLUMN revoked_by uuid;
ALTER TABLE devices ADD COLUMN revocation_reason text;
ALTER TABLE devices ADD CONSTRAINT devices_revoker_scope FOREIGN KEY(tenant_id,revoked_by) REFERENCES users(tenant_id,id);
CREATE INDEX devices_active_actor ON devices(tenant_id,user_id) WHERE revoked_at IS NULL;
