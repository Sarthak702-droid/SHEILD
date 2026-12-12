-- Local federation preserves actor IDs, memberships and case ownership.
CREATE FUNCTION public.bind_local_google_actor(_identifier text,_subject uuid)
RETURNS TABLE(id uuid,tenant_id uuid,identifier text,display_name text,active boolean)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET row_security=off AS $$
 UPDATE public.users u SET auth_user_id=_subject
 WHERE u.identifier=_identifier AND u.active AND (u.auth_user_id IS NULL OR u.auth_user_id=_subject)
 RETURNING u.id,u.tenant_id,u.identifier,u.display_name,u.active
$$;
REVOKE ALL ON FUNCTION public.bind_local_google_actor(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bind_local_google_actor(text,uuid) TO shield_app;
