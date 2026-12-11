-- Apply only after the runtime uses the prepared identity lookups.
DROP POLICY IF EXISTS server_identity_read ON public.users;
DROP POLICY IF EXISTS server_p1_user_read ON public.users;
DROP POLICY IF EXISTS server_membership_read ON public.memberships;
DROP POLICY IF EXISTS server_invitation_read ON public.invitations;
CREATE POLICY tenant_identity_read ON public.users FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE POLICY tenant_membership_read ON public.memberships FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
CREATE POLICY tenant_invitation_read ON public.invitations FOR SELECT TO shield_app USING(tenant_id=nullif((select current_setting('app.tenant_id',true)),'')::uuid);
DROP INDEX public.invitations_pending_email;
CREATE UNIQUE INDEX invitations_pending_email ON public.invitations(tenant_id,lower(email)) WHERE status NOT IN ('accepted','revoked');
