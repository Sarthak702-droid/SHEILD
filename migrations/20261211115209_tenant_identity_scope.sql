DROP POLICY IF EXISTS server_identity_read ON public.users;
DROP POLICY IF EXISTS server_p1_user_read ON public.users;
DROP POLICY IF EXISTS server_membership_read ON public.memberships;
DROP POLICY IF EXISTS server_invitation_read ON public.invitations;
CREATE POLICY tenant_identity_read ON public.users FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY tenant_membership_read ON public.memberships FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY tenant_invitation_read ON public.invitations FOR SELECT TO shield_app USING(tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
DROP INDEX public.invitations_pending_email;
CREATE UNIQUE INDEX invitations_pending_email ON public.invitations(tenant_id,lower(email)) WHERE status NOT IN ('accepted','revoked');
CREATE FUNCTION public.local_login_identity(_identifier text)
RETURNS TABLE(id uuid,tenant_id uuid,identifier text,display_name text,password_hash text,active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT u.id,u.tenant_id,u.identifier,u.display_name,u.password_hash,u.active FROM public.users u WHERE u.identifier=_identifier AND u.active
$$;
CREATE FUNCTION public.local_session_actor(_token_hash text)
RETURNS TABLE(id uuid,tenant_id uuid,identifier text,display_name text,active boolean,auth_user_id uuid,csrf text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT u.id,u.tenant_id,u.identifier,u.display_name,u.active,u.auth_user_id,s.csrf FROM public.sessions s JOIN public.users u ON u.id=s.user_id WHERE s.token_hash=_token_hash AND s.expires_at>now() AND u.active
$$;
REVOKE ALL ON FUNCTION public.local_login_identity(text),public.local_session_actor(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.local_login_identity(text),public.local_session_actor(text) TO shield_app;
CREATE FUNCTION public.lookup_pending_invitation(_email text,_subject uuid)
RETURNS TABLE(invitation_id uuid,tenant_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT i.id,i.tenant_id FROM public.invitations i
 WHERE lower(i.email)=lower(_email)
   AND _subject=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
   AND lower(_email)=lower(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'email')
   
   AND i.status IN ('sent','failed','delivery_uncertain','accepted')
   AND (i.status='accepted' OR i.expires_at>now())
   AND (i.provider_auth_id IS NULL OR i.provider_auth_id=_subject)
 ORDER BY i.created_at DESC,i.id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.lookup_pending_invitation(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_pending_invitation(text,uuid) TO shield_app;
