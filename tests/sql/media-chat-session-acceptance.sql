BEGIN;
DO $test$
DECLARE fixture uuid:=gen_random_uuid(); msg uuid; next_msg uuid; v uuid; token text:=repeat('a',64); network text:=repeat('1',64);
BEGIN
 INSERT INTO public.matches(id,league,home_team,away_team,match_date,status) VALUES(fixture,'CI session fixture','Home','Away',now()-interval '10 minutes','LIVE');
 IF public.get_media_chat_session(token)<>'join' THEN RAISE EXCEPTION 'unjoined visitor active'; END IF;
 BEGIN
  PERFORM public.submit_media_chat_session(token,network,fixture,'hello',NULL);
  RAISE EXCEPTION 'unjoined visitor accepted';
 EXCEPTION WHEN no_data_found THEN NULL; END;
 msg:=public.submit_media_chat_with_email(token,network,fixture,'hello',NULL,'fan@example.com',true);
 SELECT visitor_id INTO v FROM public.media_match_chat_messages WHERE id=msg;
 IF public.get_media_chat_session(token)<>'active' THEN RAISE EXCEPTION 'join not persisted'; END IF;
 -- Simulate passage of the message cooldown without sleeping or touching production.
 UPDATE public.media_match_chat_messages SET created_at=now()-interval '4 seconds' WHERE id=msg;
 next_msg:=public.submit_media_chat_session(token,network,fixture,'again',NULL);
 IF NOT EXISTS(SELECT 1 FROM public.media_chat_message_contacts WHERE message_id=next_msg AND email='fan@example.com' AND visitor_id=v) THEN RAISE EXCEPTION 'returning contact attribution lost'; END IF;
 IF (SELECT count(*) FROM public.media_chat_email_consent_events WHERE visitor_id=v)<>1 THEN RAISE EXCEPTION 'returning chat changed consent'; END IF;
 UPDATE public.media_chat_email_contacts SET last_chat_at=now()-interval '31 days' WHERE visitor_id=v;
 IF public.get_media_chat_session(token)<>'join' THEN RAISE EXCEPTION 'expired session accepted'; END IF;
 BEGIN
  PERFORM public.submit_media_chat_session(token,network,fixture,'expired',NULL);
  RAISE EXCEPTION 'expired submission accepted';
 EXCEPTION WHEN no_data_found THEN NULL; END;
 UPDATE public.media_chat_email_contacts SET last_chat_at=now() WHERE visitor_id=v;
 UPDATE public.media_visitor_participants SET suspended_at=now() WHERE id=v;
 IF public.get_media_chat_session(token)<>'blocked' THEN RAISE EXCEPTION 'suspension ignored'; END IF;
 BEGIN
  PERFORM public.submit_media_chat_session(token,network,fixture,'blocked',NULL);
  RAISE EXCEPTION 'suspension bypassed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF has_function_privilege('factsport_v2_reader','public.get_media_chat_session(text)','EXECUTE') OR has_table_privilege('factsport_v2_community_api','public.media_chat_email_contacts','SELECT') THEN RAISE EXCEPTION 'session capability leak'; END IF;
END $test$;
ROLLBACK;
