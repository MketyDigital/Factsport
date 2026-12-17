-- Private, unverified chat contact and explicit opt-in history. No email dispatch.
BEGIN;
CREATE TABLE public.media_chat_email_contacts (
  visitor_id uuid NOT NULL REFERENCES public.media_visitor_participants(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  marketing_consent boolean NOT NULL DEFAULT false,
  consent_updated_at timestamptz NOT NULL DEFAULT now(),
  consent_version text NOT NULL DEFAULT 'chat-email-v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_chat_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(visitor_id,email)
);
CREATE TABLE public.media_chat_email_consent_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  visitor_id uuid NOT NULL,
  email text NOT NULL,
  marketing_consent boolean NOT NULL,
  consent_version text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(visitor_id,email) REFERENCES public.media_chat_email_contacts(visitor_id,email) ON DELETE CASCADE
);
REVOKE ALL ON public.media_chat_email_contacts,public.media_chat_email_consent_events FROM PUBLIC,factsport_v2_reader,factsport_v2_community_api,factsport_v2_editorial_writer,factsport_v2_prediction_api;
REVOKE ALL ON SEQUENCE public.media_chat_email_consent_events_id_seq FROM PUBLIC,factsport_v2_reader,factsport_v2_community_api;
CREATE FUNCTION public.submit_media_chat_with_email(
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
 RETURN v_message;
END $function$;
REVOKE ALL ON FUNCTION public.submit_media_chat_with_email(text,text,uuid,text,uuid,text,boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.submit_anonymous_media_chat(text,text,uuid,text,uuid) FROM factsport_v2_community_api;
GRANT EXECUTE ON FUNCTION public.submit_media_chat_with_email(text,text,uuid,text,uuid,text,boolean) TO factsport_v2_community_api;
COMMIT;
