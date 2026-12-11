-- Apply only after the runtime uses the prepared identity lookups.
DROP POLICY IF EXISTS server_identity_read ON shield.users;
DROP POLICY IF EXISTS server_p1_user_read ON shield.users;
DROP POLICY IF EXISTS server_membership_read ON shield.memberships;
DROP POLICY IF EXISTS server_invitation_read ON shield.invitations;
CREATE POLICY tenant_identity_read ON shield.users FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE POLICY tenant_membership_read ON shield.memberships FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE POLICY tenant_invitation_read ON shield.invitations FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DROP INDEX shield.invitations_pending_email;
CREATE UNIQUE INDEX invitations_pending_email ON shield.invitations(tenant_id,lower(email)) WHERE status NOT IN ('accepted','revoked');
