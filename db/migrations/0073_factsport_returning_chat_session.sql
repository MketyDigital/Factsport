-- Returning chat sessions use the existing signed browser identity.
-- Only a status is returned; private contact details never leave PostgreSQL.
BEGIN;
CREATE FUNCTION public.get_media_chat_session(p_token_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE v_id uuid; v_suspended timestamptz; v_email text; v_last timestamptz;
BEGIN
 IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN 'join'; END IF;
 SELECT id,suspended_at INTO v_id,v_suspended FROM public.media_visitor_participants WHERE token_hash=p_token_hash;
 IF v_id IS NULL THEN RETURN 'join'; END IF;
 IF v_suspended IS NOT NULL THEN RETURN 'blocked'; END IF;
 SELECT email,last_chat_at INTO v_email,v_last FROM public.media_chat_email_contacts
 WHERE visitor_id=v_id ORDER BY last_chat_at DESC,email LIMIT 1;
 IF v_email IS NULL THEN RETURN 'join'; END IF;
 IF EXISTS(SELECT 1 FROM public.media_chat_email_blocks WHERE email_key=lower(v_email) AND lifted_at IS NULL) THEN RETURN 'blocked'; END IF;
 IF v_last < now()-interval '30 days' THEN RETURN 'join'; END IF;
 RETURN 'active';
END $function$;
CREATE FUNCTION public.submit_media_chat_session(p_token_hash text,p_network_hash text,p_match_id uuid,p_message text,p_reply_to uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE v_state text; v_id uuid; v_email text; v_consent boolean;
BEGIN
 v_state:=public.get_media_chat_session(p_token_hash);
 IF v_state='blocked' THEN RAISE EXCEPTION 'community_chat_blocked' USING ERRCODE='42501'; END IF;
 IF v_state<>'active' THEN RAISE EXCEPTION 'chat_session_required' USING ERRCODE='P0002'; END IF;
 SELECT id INTO STRICT v_id FROM public.media_visitor_participants WHERE token_hash=p_token_hash;
 SELECT email INTO STRICT v_email FROM public.media_chat_email_contacts WHERE visitor_id=v_id ORDER BY last_chat_at DESC,email LIMIT 1;
 -- Serialize with the existing email ban/consent update path, then read current
 -- consent. Do not trust a cached client choice or re-enroll a returning fan.
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(v_email),1072));
 SELECT marketing_consent INTO v_consent FROM public.media_chat_email_contacts
 WHERE visitor_id=v_id AND email=v_email AND last_chat_at>=now()-interval '30 days' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'chat_session_required' USING ERRCODE='P0002'; END IF;
 RETURN public.submit_media_chat_with_email(p_token_hash,p_network_hash,p_match_id,p_message,p_reply_to,v_email,v_consent);
END $function$;
REVOKE ALL ON FUNCTION public.get_media_chat_session(text),public.submit_media_chat_session(text,text,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_media_chat_session(text),public.submit_media_chat_session(text,text,uuid,text,uuid) TO factsport_v2_community_api;
COMMIT;
