-- Local federation preserves actor IDs, memberships and case ownership.
CREATE FUNCTION shield.bind_local_google_actor(_identifier text,_subject uuid)
RETURNS TABLE(id uuid,tenant_id uuid,identifier text,display_name text,active boolean)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp SET row_security=off AS $$
 UPDATE shield.users u SET auth_user_id=_subject
 WHERE u.identifier=_identifier AND u.active AND (u.auth_user_id IS NULL OR u.auth_user_id=_subject)
 RETURNING u.id,u.tenant_id,u.identifier,u.display_name,u.active
$$;
REVOKE ALL ON FUNCTION shield.bind_local_google_actor(text,uuid) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_app') THEN
  GRANT EXECUTE ON FUNCTION shield.bind_local_google_actor(text,uuid) TO shield_app;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON FUNCTION shield.bind_local_google_actor(text,uuid) FROM anon;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
  REVOKE ALL ON FUNCTION shield.bind_local_google_actor(text,uuid) FROM authenticated;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='shield_worker') THEN
  REVOKE ALL ON FUNCTION shield.bind_local_google_actor(text,uuid) FROM shield_worker;
 END IF;
END $$;
