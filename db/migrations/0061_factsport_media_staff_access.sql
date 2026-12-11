-- Media staff enrollment: narrowly scoped owner/admin-controlled access management.
BEGIN;

CREATE TABLE public.media_staff_access_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.app_users(id) ON DELETE RESTRICT,
  email_hint text CHECK (email_hint IS NULL OR char_length(email_hint) <= 320),
  email_verified boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.media_staff_access_profiles FROM PUBLIC, factsport_v2_reader,
  factsport_v2_editorial_writer, factsport_v2_schedule_writer, factsport_v2_espn_writer,
  factsport_v2_media_automation_writer, factsport_v2_social_dispatcher;

-- The application verifies the encrypted enrollment proof and active actor
-- session before calling these narrowly scoped functions; no general writes
-- to app_users, external_identities or memberships are granted to the runtime.
CREATE FUNCTION public.media_staff_grant(
  p_actor uuid, p_issuer text, p_subject text, p_email text,
  p_email_verified boolean, p_role text, p_issued_at bigint
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE target uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('factsport-media-access'));
  IF NOT EXISTS (SELECT 1 FROM public.media_editorial_memberships
    WHERE user_id=p_actor AND role_key='media_admin' AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'media_access_denied' USING ERRCODE='42501';
  END IF;
  IF p_issuer IS NULL OR p_issuer NOT LIKE 'https://%' OR char_length(p_issuer)>1000
    OR p_subject IS NULL OR char_length(p_subject) NOT BETWEEN 1 AND 512
    OR p_role IS NULL OR p_role NOT IN ('writer','editor','publisher','social_manager','media_admin')
    OR char_length(coalesce(p_email,''))>320
    OR p_issued_at IS NULL OR p_issued_at < extract(epoch FROM now()) - 1805
    OR p_issued_at > extract(epoch FROM now()) + 5 THEN
    RAISE EXCEPTION 'invalid_media_access_request' USING ERRCODE='22023';
  END IF;
  SELECT user_id INTO target FROM public.external_identities WHERE issuer=p_issuer AND subject=p_subject;
  IF target IS NULL THEN
    INSERT INTO public.app_users DEFAULT VALUES RETURNING id INTO target;
    INSERT INTO public.external_identities (issuer,subject,user_id) VALUES (p_issuer,p_subject,target);
  END IF;
  IF target=p_actor THEN RAISE EXCEPTION 'self_grant_not_allowed' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.media_editorial_memberships
    WHERE user_id=target AND role_key=p_role AND revoked_at >= to_timestamp(p_issued_at)) THEN
    RAISE EXCEPTION 'fresh_enrollment_required_after_revocation' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.media_editorial_memberships
    WHERE user_id=target AND role_key=p_role AND revoked_at IS NULL) THEN RETURN target; END IF;
  INSERT INTO public.media_editorial_memberships (user_id,role_key,granted_by,grant_reason)
    VALUES (target,p_role,p_actor,'Verified Entra enrollment approved by Media administrator');
  INSERT INTO public.media_staff_access_profiles (user_id,email_hint,email_verified)
    VALUES (target,p_email,coalesce(p_email_verified,false))
    ON CONFLICT (user_id) DO UPDATE SET email_hint=EXCLUDED.email_hint,
      email_verified=EXCLUDED.email_verified,updated_at=now();
  INSERT INTO public.media_editorial_audit_events (actor_user_id,action,target_user_id,details)
    VALUES (p_actor,'membership_granted',target,jsonb_build_object('role',p_role,'method','verified_entra_enrollment'));
  RETURN target;
END
$function$;

CREATE FUNCTION public.media_staff_roster(p_actor uuid)
RETURNS TABLE(user_id uuid, email_hint text, email_verified boolean, role_key text, granted_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.media_editorial_memberships m
    WHERE m.user_id=p_actor AND m.role_key='media_admin' AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'media_access_denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT m.user_id,p.email_hint,coalesce(p.email_verified,false),m.role_key,m.granted_at
    FROM public.media_editorial_memberships m LEFT JOIN public.media_staff_access_profiles p ON p.user_id=m.user_id
    WHERE m.revoked_at IS NULL ORDER BY m.granted_at DESC,m.user_id,m.role_key LIMIT 500;
END
$function$;

CREATE FUNCTION public.media_staff_revoke(p_actor uuid,p_target uuid,p_role text,p_reason text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('factsport-media-access'));
  IF NOT EXISTS (SELECT 1 FROM public.media_editorial_memberships
    WHERE user_id=p_actor AND role_key='media_admin' AND revoked_at IS NULL)
    OR p_actor=p_target THEN RAISE EXCEPTION 'media_access_denied' USING ERRCODE='42501'; END IF;
  IF p_role IS NULL OR p_role NOT IN ('writer','editor','publisher','social_manager','media_admin')
    OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'invalid_media_access_request' USING ERRCODE='22023';
  END IF;
  IF p_role='media_admin' AND (SELECT count(*) FROM public.media_editorial_memberships
    WHERE role_key='media_admin' AND revoked_at IS NULL)<=1 THEN
    RAISE EXCEPTION 'last_media_admin' USING ERRCODE='42501';
  END IF;
  UPDATE public.media_editorial_memberships SET revoked_at=now(),revoked_by=p_actor,revoke_reason=btrim(p_reason)
    WHERE user_id=p_target AND role_key=p_role AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.media_editorial_audit_events (actor_user_id,action,target_user_id,details)
    VALUES (p_actor,'membership_revoked',p_target,jsonb_build_object('role',p_role,'reason',btrim(p_reason)));
  RETURN true;
END
$function$;

REVOKE ALL ON FUNCTION public.media_staff_grant(uuid,text,text,text,boolean,text,bigint),
  public.media_staff_roster(uuid),public.media_staff_revoke(uuid,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.media_staff_grant(uuid,text,text,text,boolean,text,bigint),
  public.media_staff_roster(uuid),public.media_staff_revoke(uuid,uuid,text,text) TO factsport_v2_editorial_writer;

COMMIT;
