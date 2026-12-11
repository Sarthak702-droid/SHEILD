SET LOCAL search_path=shield,extensions,public;
-- One global monotonic watermark; signatures contain no tenant data.
CREATE TABLE worker_trigger_state (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    last_timestamp bigint NOT NULL CHECK (last_timestamp >= 0)
);
INSERT INTO worker_trigger_state VALUES (true, 0);
ALTER TABLE worker_trigger_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_trigger_state FORCE ROW LEVEL SECURITY;
CREATE POLICY worker_trigger_runtime ON worker_trigger_state TO shield_app
    USING (true) WITH CHECK (true);
GRANT SELECT, UPDATE ON worker_trigger_state TO shield_app;
REVOKE ALL ON shield.worker_trigger_state FROM PUBLIC,anon,authenticated,shield_worker;
