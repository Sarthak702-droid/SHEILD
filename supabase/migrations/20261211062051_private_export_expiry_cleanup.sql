SET LOCAL search_path=shield,extensions,public;
GRANT SELECT,DELETE ON private_exports TO shield_worker;
GRANT DELETE ON private_exports TO shield_app;
CREATE INDEX private_exports_expiry ON private_exports(tenant_id,expires_at,id);
