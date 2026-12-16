BEGIN;
DO $test$
DECLARE fixture uuid:=gen_random_uuid(); msg uuid; v uuid;
BEGIN
 INSERT INTO public.matches(id,league,home_team,away_team,match_date,status) VALUES(fixture,'CI email fixture','Home','Away',now()-interval '10 minutes','LIVE');
 IF has_function_privilege('factsport_v2_community_api','public.submit_anonymous_media_chat(text,text,uuid,text,uuid)','EXECUTE') OR NOT has_function_privilege('factsport_v2_community_api','public.submit_media_chat_with_email(text,text,uuid,text,uuid,text,boolean)','EXECUTE') OR has_table_privilege('factsport_v2_community_api','public.media_chat_email_contacts','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'email role boundary'; END IF;
 BEGIN
  PERFORM public.submit_media_chat_with_email(repeat('a',64),repeat('1',64),fixture,'hello',NULL,'bad',false);
  RAISE EXCEPTION 'bad email accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
 msg:=public.submit_media_chat_with_email(repeat('a',64),repeat('1',64),fixture,'hello',NULL,'Fan@EXAMPLE.COM',false);
 SELECT visitor_id INTO v FROM public.media_match_chat_messages WHERE id=msg;
 IF NOT EXISTS(SELECT 1 FROM public.media_chat_email_contacts WHERE visitor_id=v AND email='Fan@example.com' AND marketing_consent=false) THEN RAISE EXCEPTION 'nonconsenting chat failed'; END IF;
 PERFORM public.submit_media_chat_with_email(repeat('b',64),repeat('2',64),fixture,'hello',NULL,'Fan@example.com',true);
 IF (SELECT count(*) FROM public.media_chat_email_contacts WHERE email='Fan@example.com')<>2 OR (SELECT count(*) FROM public.media_chat_email_consent_events WHERE email='Fan@example.com' AND marketing_consent=true)<>1 THEN RAISE EXCEPTION 'consent separation failed'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='public_media_match_chat_messages' AND column_name ILIKE '%email%') THEN RAISE EXCEPTION 'public email exposure'; END IF;
END $test$;
ROLLBACK;
