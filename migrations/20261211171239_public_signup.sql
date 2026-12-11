-- Public accounts get an isolated tenant and no site or administrative grants.
CREATE FUNCTION public.register_public_account(_email text,_name text,_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE account_id uuid := gen_random_uuid(); tenant uuid := gen_random_uuid();
BEGIN
 INSERT INTO public.tenants(id,name) VALUES(tenant,'Personal workspace');
 INSERT INTO public.users(id,tenant_id,identifier,display_name,password_hash)
 VALUES(account_id,tenant,lower(_email),_name,_hash);
 RETURN account_id;
END $$;
REVOKE ALL ON FUNCTION public.register_public_account(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_public_account(text,text,text) TO shield_app;
