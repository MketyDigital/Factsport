BEGIN;
DO $test$
DECLARE fixture uuid:=gen_random_uuid(); msg uuid; msg2 uuid; v uuid; admin_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.app_users(id) VALUES(admin_id),(other_id);
 INSERT INTO public.media_editorial_memberships(user_id,role_key,granted_by,grant_reason) VALUES(admin_id,'media_admin',admin_id,'Disposable moderation CI');
 INSERT INTO public.matches(id,league,home_team,away_team,match_date,status) VALUES(fixture,'CI moderation fixture','Home','Away',now()-interval '10 minutes','LIVE');
 msg:=public.submit_media_chat_with_email(repeat('a',64),repeat('1',64),fixture,'hello',NULL,'Fan@EXAMPLE.COM',false);
 SELECT visitor_id INTO v FROM public.media_match_chat_messages WHERE id=msg;
 IF NOT EXISTS(SELECT 1 FROM public.media_chat_message_contacts WHERE message_id=msg AND visitor_id=v AND email='Fan@example.com') THEN RAISE EXCEPTION 'missing private message association'; END IF;
 IF has_table_privilege('factsport_v2_community_api','public.media_chat_message_contacts','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('factsport_v2_community_api','public.moderate_media_chat_message(uuid,uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'moderator privilege leak'; END IF;
 BEGIN
  PERFORM public.moderate_media_chat_message(other_id,msg,'hide','Unauthorized CI');
  RAISE EXCEPTION 'non-admin moderation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.moderate_media_chat_message(admin_id,msg,'hide','CI moderation');
 IF EXISTS(SELECT 1 FROM public.public_media_match_chat_messages WHERE id=msg) THEN RAISE EXCEPTION 'hidden message exposed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.media_match_chat_messages WHERE id=msg AND hidden_by=admin_id AND hidden_at IS NOT NULL) THEN RAISE EXCEPTION 'missing moderation actor'; END IF;
 PERFORM public.moderate_media_chat_message(admin_id,msg,'block_email','CI abuse');
 BEGIN
  PERFORM public.submit_media_chat_with_email(repeat('b',64),repeat('2',64),fixture,'hello',NULL,'fan@example.com',false);
  RAISE EXCEPTION 'blocked email bypassed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.submit_media_chat_with_email(repeat('a',64),repeat('1',64),fixture,'hello',NULL,'other@example.com',false);
  RAISE EXCEPTION 'suspended visitor bypassed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.moderate_media_chat_message(admin_id,msg,'lift_email','CI appeal');
 msg2:=public.submit_media_chat_with_email(repeat('b',64),repeat('2',64),fixture,'hello',NULL,'fan@example.com',false);
 IF msg2 IS NULL THEN RAISE EXCEPTION 'email block not lifted'; END IF;
 IF (SELECT count(*) FROM public.media_chat_moderation_events WHERE message_id=msg AND moderator_user_id=admin_id)<>3 THEN RAISE EXCEPTION 'missing moderation audit'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='public_media_match_chat_messages' AND column_name IN ('email','visitor_id','token_hash')) THEN RAISE EXCEPTION 'public identity exposure'; END IF;
END $test$;
ROLLBACK;
