CREATE FUNCTION shield.lock_actor_scope(actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp AS $$
DECLARE tenant uuid := nullif(current_setting('app.tenant_id',true),'')::uuid;
BEGIN
    PERFORM 1 FROM shield.users WHERE id=actor AND tenant_id=tenant AND active FOR SHARE;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM 1 FROM shield.memberships m JOIN shield.sites s ON s.id=m.site_id
        WHERE m.user_id=actor AND m.tenant_id=tenant AND m.active AND s.active
        ORDER BY m.site_id,m.role FOR SHARE OF m,s;
    PERFORM 1 FROM shield.site_config_owners WHERE user_id=actor AND tenant_id=tenant AND active
        ORDER BY site_id FOR SHARE;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION shield.lock_actor_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shield.lock_actor_scope(uuid) TO shield_app;
REVOKE ALL ON FUNCTION shield.lock_actor_scope(uuid) FROM anon,authenticated,shield_worker;
