DROP POLICY IF EXISTS server_identity_read ON shield.users;
DROP POLICY IF EXISTS server_p1_user_read ON shield.users;
DROP POLICY IF EXISTS server_membership_read ON shield.memberships;
DROP POLICY IF EXISTS server_invitation_read ON shield.invitations;
CREATE POLICY tenant_identity_read ON shield.users FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY tenant_membership_read ON shield.memberships FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY tenant_invitation_read ON shield.invitations FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
DROP INDEX shield.invitations_pending_email;
CREATE UNIQUE INDEX invitations_pending_email ON shield.invitations(tenant_id,lower(email)) WHERE status NOT IN ('accepted','revoked');
CREATE FUNCTION shield.identity_actor(_subject uuid)
RETURNS TABLE(id uuid,tenant_id uuid,identifier text,display_name text,active boolean,auth_user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,shield AS $$
 SELECT u.id,u.tenant_id,u.identifier,u.display_name,u.active,u.auth_user_id FROM shield.users u
 WHERE u.auth_user_id=_subject AND u.active
 AND _subject=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
 AND shield.identity_session_active(_subject,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid)
$$;
REVOKE ALL ON FUNCTION shield.identity_actor(uuid) FROM PUBLIC,anon,authenticated,shield_worker;
GRANT EXECUTE ON FUNCTION shield.identity_actor(uuid) TO shield_app;
CREATE FUNCTION shield.lookup_pending_invitation(_email text,_subject uuid)
RETURNS TABLE(invitation_id uuid,tenant_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,shield AS $$
 SELECT i.id,i.tenant_id FROM shield.invitations i
 WHERE lower(i.email)=lower(_email)
   AND _subject=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
   AND lower(_email)=lower(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'email')
   AND shield.identity_session_active(_subject,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid) AND EXISTS(SELECT 1 FROM auth.users a WHERE a.id=_subject AND lower(a.email)=lower(_email) AND a.email_confirmed_at IS NOT NULL AND NOT a.is_anonymous AND a.deleted_at IS NULL)
   AND i.status IN ('sent','failed','delivery_uncertain','accepted')
   AND (i.status='accepted' OR i.expires_at>now())
   AND (i.provider_auth_id IS NULL OR i.provider_auth_id=_subject)
 ORDER BY i.created_at DESC,i.id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION shield.lookup_pending_invitation(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shield.lookup_pending_invitation(text,uuid) TO shield_app;
REVOKE ALL ON FUNCTION shield.lookup_pending_invitation(text,uuid) FROM anon,authenticated,shield_worker;
