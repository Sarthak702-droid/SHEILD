-- Server-only bridge from an unused personal account to an explicitly accepted team invitation.
CREATE FUNCTION shield.claim_invitation_account(_subject uuid,_invitation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,shield,pg_temp AS $$
DECLARE invited shield.invitations%ROWTYPE; existing shield.users%ROWTYPE; uid uuid;
BEGIN
 IF _subject IS DISTINCT FROM (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
 THEN RAISE EXCEPTION 'Verified invitation identity required' USING ERRCODE='42501'; END IF;
 IF NOT shield.identity_session_active(_subject,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid)
 OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=_subject AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL AND NOT is_anonymous)
 THEN RAISE EXCEPTION 'Live verified identity required' USING ERRCODE='42501'; END IF;
 SELECT * INTO invited FROM shield.invitations WHERE id=_invitation FOR UPDATE;
 IF invited.id IS NULL OR invited.status NOT IN ('sent','failed','delivery_uncertain') OR invited.expires_at<=now()
 OR lower(invited.email) IS DISTINCT FROM lower(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'email')
 OR (invited.provider_auth_id IS NOT NULL AND invited.provider_auth_id<>_subject)
 OR NOT EXISTS(SELECT 1 FROM shield.sites WHERE id=invited.site_id AND tenant_id=invited.tenant_id AND active)
 OR NOT EXISTS(SELECT 1 FROM shield.memberships m JOIN shield.users a ON a.id=m.user_id
 WHERE m.site_id=invited.site_id AND m.user_id=invited.created_by AND m.role='tenant_admin' AND m.active AND a.active)
 THEN RAISE EXCEPTION 'Invitation no longer authorized' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('signup:'||_subject::text,0));
 SELECT * INTO existing FROM shield.users WHERE auth_user_id=_subject FOR UPDATE;
 IF existing.id IS NOT NULL THEN
  IF NOT existing.active OR lower(existing.identifier)<>lower(invited.email)
  THEN RAISE EXCEPTION 'Account unavailable' USING ERRCODE='42501'; END IF;
  IF existing.tenant_id<>invited.tenant_id THEN
   -- Never move a team account or any workspace that has operational data.
   IF NOT EXISTS(SELECT 1 FROM shield.tenants WHERE id=existing.tenant_id AND name='Personal workspace')
   OR EXISTS(SELECT 1 FROM shield.users WHERE tenant_id=existing.tenant_id AND id<>existing.id)
   OR EXISTS(SELECT 1 FROM shield.sites WHERE tenant_id=existing.tenant_id)
   OR EXISTS(SELECT 1 FROM shield.memberships WHERE user_id=existing.id)
   OR EXISTS(SELECT 1 FROM shield.devices WHERE tenant_id=existing.tenant_id)
   OR EXISTS(SELECT 1 FROM shield.sync_operations WHERE tenant_id=existing.tenant_id)
   THEN RAISE EXCEPTION 'Existing workspace requires administrator-assisted onboarding' USING ERRCODE='23505'; END IF;
   UPDATE shield.users SET tenant_id=invited.tenant_id WHERE id=existing.id;
   -- Keep the empty personal tenant as history; no unrelated data is deleted.
  END IF;
  RETURN existing.id;
 END IF;
 IF EXISTS(SELECT 1 FROM shield.users WHERE lower(identifier)=lower(invited.email))
 THEN RAISE EXCEPTION 'Account already configured' USING ERRCODE='23505'; END IF;
 uid:=gen_random_uuid();
 INSERT INTO shield.users(id,tenant_id,identifier,display_name,password_hash,auth_user_id)
 VALUES(uid,invited.tenant_id,invited.email,invited.display_name,'supabase-managed',_subject);
 RETURN uid;
END $$;
REVOKE ALL ON FUNCTION shield.claim_invitation_account(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shield.claim_invitation_account(uuid,uuid) TO shield_app;

REVOKE ALL ON FUNCTION shield.claim_invitation_account(uuid,uuid) FROM anon,authenticated,shield_worker;
