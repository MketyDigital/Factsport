-- Private message attribution and operator-only moderation; public aliases unchanged.
BEGIN;
CREATE TABLE public.media_chat_message_contacts(
 message_id uuid PRIMARY KEY REFERENCES public.media_match_chat_messages(id) ON DELETE CASCADE,
 visitor_id uuid NOT NULL,
 email text NOT NULL,
 FOREIGN KEY(visitor_id,email) REFERENCES public.media_chat_email_contacts(visitor_id,email) ON DELETE CASCADE
);
CREATE INDEX media_chat_message_contacts_email_idx ON public.media_chat_message_contacts(lower(email));
CREATE TABLE public.media_chat_email_blocks(
 email_key text PRIMARY KEY CHECK(email_key=lower(email_key)),
 blocked_at timestamptz NOT NULL DEFAULT now(),
 lifted_at timestamptz,
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 500)
);
CREATE TABLE public.media_chat_moderation_events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 message_id uuid REFERENCES public.media_match_chat_messages(id) ON DELETE SET NULL,
 visitor_id uuid REFERENCES public.media_visitor_participants(id) ON DELETE SET NULL,
 action text NOT NULL CHECK(action IN ('hide','suspend_visitor','block_email','lift_email','restore_visitor')),
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 500),
 moderator_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 operator_name text NOT NULL DEFAULT session_user,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.media_chat_message_contacts,public.media_chat_email_blocks,public.media_chat_moderation_events FROM PUBLIC,factsport_v2_reader,factsport_v2_community_api,factsport_v2_editorial_writer,factsport_v2_prediction_api;
REVOKE ALL ON SEQUENCE public.media_chat_moderation_events_id_seq FROM PUBLIC,factsport_v2_reader,factsport_v2_community_api;
CREATE OR REPLACE FUNCTION public.submit_media_chat_with_email(
 p_token_hash text,p_network_hash text,p_match_id uuid,p_message text,p_reply_to uuid,p_email text,p_marketing_consent boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE v_email text; v_local text; v_domain text; v_message uuid; v_visitor uuid; v_previous boolean;
BEGIN
 IF p_email IS NULL OR p_marketing_consent IS NULL OR char_length(btrim(p_email))>254 THEN
  RAISE EXCEPTION 'invalid_chat_email' USING ERRCODE='22023';
 END IF;
 v_email:=btrim(p_email);
 v_local:=split_part(v_email,'@',1);
 v_domain:=lower(split_part(v_email,'@',2));
 IF char_length(v_local) NOT BETWEEN 1 AND 64 OR v_email NOT LIKE '%@%' OR split_part(v_email,'@',3)<>'' OR
   v_email !~ $email$^[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]+)*@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$email$ OR
   reverse(split_part(reverse(v_domain),'.',1)) !~ '[A-Za-z]' THEN
  RAISE EXCEPTION 'invalid_chat_email' USING ERRCODE='22023';
 END IF;
 v_email:=v_local||'@'||v_domain;
 -- Serialize case-insensitive email bans with submissions. Email is unverified,
 -- so a block is a moderation restriction, not proof of someone's identity.
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(v_email),1072));
 IF EXISTS (SELECT 1 FROM public.media_chat_email_blocks WHERE email_key=lower(v_email) AND lifted_at IS NULL) THEN
  RAISE EXCEPTION 'community_chat_blocked' USING ERRCODE='42501';
 END IF;
 -- Existing transaction enforces visitor, network, message, reply and match limits.
 v_message:=public.submit_anonymous_media_chat(p_token_hash,p_network_hash,p_match_id,p_message,p_reply_to);
 SELECT visitor_id INTO STRICT v_visitor FROM public.media_match_chat_messages WHERE id=v_message;
 SELECT marketing_consent INTO v_previous FROM public.media_chat_email_contacts WHERE visitor_id=v_visitor AND email=v_email FOR UPDATE;
 INSERT INTO public.media_chat_email_contacts(visitor_id,email,marketing_consent)
 VALUES(v_visitor,v_email,p_marketing_consent)
 ON CONFLICT(visitor_id,email) DO UPDATE SET
   last_chat_at=now(),marketing_consent=EXCLUDED.marketing_consent,
   consent_updated_at=CASE WHEN media_chat_email_contacts.marketing_consent IS DISTINCT FROM EXCLUDED.marketing_consent THEN now() ELSE media_chat_email_contacts.consent_updated_at END;
 IF v_previous IS DISTINCT FROM p_marketing_consent THEN
  INSERT INTO public.media_chat_email_consent_events(visitor_id,email,marketing_consent,consent_version)
  VALUES(v_visitor,v_email,p_marketing_consent,'chat-email-v1');
 END IF;
 INSERT INTO public.media_chat_message_contacts(message_id,visitor_id,email)
 VALUES(v_message,v_visitor,v_email);
 RETURN v_message;
END $function$;

-- Operator-only: the exact message determines which visitor and supplied email
-- to restrict. A shared/spoofed email can affect innocent users; opt in to the
-- email block only after review. Hide the selected message, not all history.
CREATE FUNCTION public.moderate_media_chat_message(p_actor uuid,p_message uuid,p_action text,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
DECLARE v_visitor uuid; v_email text;
BEGIN
 -- Require a real, active Media administrator; preserve the existing hide-actor constraint.
 IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.media_editorial_memberships WHERE user_id=p_actor AND role_key='media_admin' AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'moderation_actor_not_authorized' USING ERRCODE='42501';
 END IF;
 IF p_action IS NULL OR p_action NOT IN ('hide','suspend_visitor','block_email','lift_email','restore_visitor') OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'invalid_moderation_action' USING ERRCODE='22023';
 END IF;
 SELECT m.visitor_id,c.email INTO v_visitor,v_email FROM public.media_match_chat_messages m LEFT JOIN public.media_chat_message_contacts c ON c.message_id=m.id WHERE m.id=p_message;
 IF NOT FOUND OR v_visitor IS NULL THEN RAISE EXCEPTION 'unknown_guest_message' USING ERRCODE='22023'; END IF;
 IF p_action IN ('block_email','lift_email') THEN
  IF v_email IS NULL THEN RAISE EXCEPTION 'email_not_recorded' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(lower(v_email),1072));
 END IF;
 IF p_action='hide' THEN
  UPDATE public.media_match_chat_messages SET hidden_at=now(),hidden_by=p_actor WHERE id=p_message AND hidden_at IS NULL;
 ELSIF p_action='suspend_visitor' THEN
  UPDATE public.media_visitor_participants SET suspended_at=COALESCE(suspended_at,now()) WHERE id=v_visitor;
 ELSIF p_action='restore_visitor' THEN
  UPDATE public.media_visitor_participants SET suspended_at=NULL WHERE id=v_visitor;
 ELSIF p_action='block_email' THEN
  INSERT INTO public.media_chat_email_blocks(email_key,reason) VALUES(lower(v_email),btrim(p_reason))
  ON CONFLICT(email_key) DO UPDATE SET lifted_at=NULL,blocked_at=now(),reason=EXCLUDED.reason;
  UPDATE public.media_visitor_participants SET suspended_at=COALESCE(suspended_at,now()) WHERE id=v_visitor;
 ELSE
  UPDATE public.media_chat_email_blocks SET lifted_at=now() WHERE email_key=lower(v_email) AND lifted_at IS NULL;
 END IF;
 INSERT INTO public.media_chat_moderation_events(message_id,visitor_id,action,reason,moderator_user_id) VALUES(p_message,v_visitor,p_action,btrim(p_reason),p_actor);
 RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.moderate_media_chat_message(uuid,uuid,text,text) FROM PUBLIC,factsport_v2_reader,factsport_v2_community_api,factsport_v2_editorial_writer,factsport_v2_prediction_api;
COMMIT;
