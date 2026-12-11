-- Only the server can provision the current verified, live identity.
CREATE FUNCTION shield.register_public_account(_subject uuid,_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp AS $$
DECLARE account_id uuid; tenant uuid := gen_random_uuid(); verified_email text;
BEGIN
 IF _subject IS DISTINCT FROM auth.uid() OR NOT shield.identity_session_active(_subject,
   (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid)
 THEN RAISE EXCEPTION 'A live identity is required' USING ERRCODE='42501'; END IF;
 SELECT lower(email) INTO verified_email FROM auth.users WHERE id=_subject
 AND email_confirmed_at IS NOT NULL AND NOT is_anonymous AND deleted_at IS NULL;
 IF verified_email IS NULL THEN RAISE EXCEPTION 'Verify your email first' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('signup:'||_subject::text,0));
 SELECT id INTO account_id FROM shield.users WHERE auth_user_id=_subject AND active;
 IF account_id IS NOT NULL THEN RETURN account_id; END IF;
 IF EXISTS(SELECT 1 FROM shield.users WHERE auth_user_id=_subject OR lower(identifier)=verified_email)
 THEN RAISE EXCEPTION 'Account already exists or is disabled' USING ERRCODE='23505'; END IF;
 IF EXISTS(SELECT 1 FROM shield.invitations WHERE lower(email)=verified_email AND status NOT IN ('accepted','revoked') AND expires_at>now())
 THEN RAISE EXCEPTION 'Accept your existing invitation first' USING ERRCODE='23505'; END IF;
 account_id := gen_random_uuid();
 INSERT INTO shield.tenants(id,name) VALUES(tenant,'Personal workspace');
 INSERT INTO shield.users(id,tenant_id,identifier,display_name,password_hash,auth_user_id)
 VALUES(account_id,tenant,verified_email,coalesce(nullif(trim(_name),''),split_part(verified_email,'@',1)),'supabase-managed',_subject);
 RETURN account_id;
END $$;
REVOKE ALL ON FUNCTION shield.register_public_account(uuid,text) FROM PUBLIC,anon,authenticated,shield_worker;
GRANT EXECUTE ON FUNCTION shield.register_public_account(uuid,text) TO shield_app;
