SET LOCAL search_path=shield,extensions,public;
-- Enforce symmetric uniqueness on case_links so (A, B) and (B, A) cannot both exist (#12).
CREATE UNIQUE INDEX IF NOT EXISTS case_links_canonical_pair_idx
  ON case_links (tenant_id, LEAST(case_id, related_case_id), GREATEST(case_id, related_case_id));
