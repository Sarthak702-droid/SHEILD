SET LOCAL search_path TO shield,extensions,public;
CREATE INDEX IF NOT EXISTS case_links_source_scope_fk_idx ON case_links(tenant_id,site_id,case_id);
CREATE INDEX IF NOT EXISTS case_links_target_scope_fk_idx ON case_links(tenant_id,site_id,related_case_id);
CREATE INDEX IF NOT EXISTS priority_reviews_scope_fk_idx ON priority_reviews(tenant_id,site_id,case_id);
CREATE INDEX IF NOT EXISTS sensitive_places_actor_fk_idx ON sensitive_places(tenant_id,actor_id);
CREATE INDEX IF NOT EXISTS site_export_grants_scope_fk_idx ON site_export_grants(tenant_id,site_id);
