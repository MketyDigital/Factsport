-- Exercise live PostgreSQL constraints and runtime grants on a disposable DB.
BEGIN;
SET LOCAL ROLE factsport_v2_editorial_writer;
INSERT INTO public.editorial_articles(id,slug,title,body_markdown,origin,status,review_status,created_at)
 VALUES('c2000000-0000-4000-8000-000000000001','ai-match-preview-c2000000000040008000000000000003','Match preview','Verified fixture context.','automated','draft','pending',now()-interval '5 minutes');
INSERT INTO public.editorial_article_revisions(id,article_id,revision_number,snapshot,workflow_status)
 VALUES('c2000000-0000-4000-8000-000000000002','c2000000-0000-4000-8000-000000000001',1,'{}','draft');
DO $$ BEGIN
 BEGIN
  UPDATE public.editorial_article_revisions SET workflow_status='published',published_at=now(),automatic_release_at=now(),automatic_release_policy='factsport-match-auto-release-v1'
   WHERE id='c2000000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'Unmarked match revision accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
UPDATE public.editorial_article_revisions SET snapshot='{"automatic_release_policy":"factsport-match-auto-release-v1"}',workflow_status='published',published_at=now(),automatic_release_at=now(),automatic_release_policy='factsport-match-auto-release-v1'
 WHERE id='c2000000-0000-4000-8000-000000000002';
UPDATE public.editorial_articles SET status='published',published_at=created_at,automatic_release_at=now(),automatic_review_pending=true
 WHERE id='c2000000-0000-4000-8000-000000000001';
INSERT INTO public.media_ai_generation_runs(run_key,task,subject_key,source_fingerprint,status,source_snapshot,claim_source_refs,article_id,revision_id,completed_at)
 VALUES('media-ai:editorial-preview:c2000000-0000-4000-8000-000000000003','match-analysis','c2000000-0000-4000-8000-000000000003',repeat('a',64),'draft_created',
 '{"automaticReleasePolicy":"factsport-match-auto-release-v1","sourceIds":["c2000000-0000-4000-8000-000000000003"],"facts":[{"id":"c2000000-0000-4000-8000-000000000003"}]}','[{"paragraph":1}]',
 'c2000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000002',now());
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_social_article_release WHERE article_id='c2000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Task/slug mismatch attested';
 END IF;
END $$;
UPDATE public.media_ai_generation_runs SET task='editorial-preview',claim_source_refs='[]'
 WHERE article_id='c2000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_social_article_release WHERE article_id='c2000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Unreferenced match release attested';
 END IF;
END $$;
UPDATE public.media_ai_generation_runs SET claim_source_refs='[{"paragraph":1}]',source_snapshot=source_snapshot-'facts'
 WHERE article_id='c2000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_social_article_release WHERE article_id='c2000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Match release without exact source facts attested';
 END IF;
END $$;
UPDATE public.media_ai_generation_runs
 SET source_snapshot=source_snapshot||jsonb_build_object('facts',jsonb_build_array(jsonb_build_object('id',subject_key)))
 WHERE article_id='c2000000-0000-4000-8000-000000000001';
DO $$
DECLARE channel uuid;
BEGIN
 SELECT id INTO STRICT channel FROM public.media_social_channels WHERE channel_key='buf_x1';
 BEGIN
  INSERT INTO public.media_social_publications(article_id,article_revision_id,auto_article_kind,channel_id,content_text,status,scheduled_at,idempotency_key,automatic_content_policy)
  VALUES('c2000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000002','morning_preview',channel,'Wrong kind','scheduled',now(),'ci-match-wrong-kind','factsport-match-social-v1');
  RAISE EXCEPTION 'Match policy accepted for daily content';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 INSERT INTO public.media_social_publications(article_id,article_revision_id,auto_article_kind,channel_id,content_text,status,scheduled_at,idempotency_key,automatic_content_policy)
 VALUES('c2000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000002','news_article',channel,'Verified match summary','scheduled',now(),'ci-match-system-share','factsport-match-social-v1');
END $$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_social_dispatcher;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.public_automatic_article_social_release WHERE article_id='c2000000-0000-4000-8000-000000000001'
   AND revision_id='c2000000-0000-4000-8000-000000000002' AND kind='news_article' AND policy='factsport-match-social-v1') THEN
  RAISE EXCEPTION 'System match attestation not visible to dispatcher';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_social_article_release WHERE article_id='c2000000-0000-4000-8000-000000000001'
   AND revision_id='c2000000-0000-4000-8000-000000000002') THEN
  RAISE EXCEPTION 'Released match revision not visible to dispatcher';
 END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_reader;
DO $$ BEGIN
 IF has_table_privilege(current_user,'public.public_automatic_article_social_release','SELECT') THEN
  RAISE EXCEPTION 'Public reader can inspect private attestation view';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_editorial_articles WHERE id='c2000000-0000-4000-8000-000000000001' AND published_at=created_at) THEN
  RAISE EXCEPTION 'Match article not publicly readable at its original date';
 END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_editorial_writer;
UPDATE public.editorial_article_revisions SET workflow_status='superseded' WHERE id='c2000000-0000-4000-8000-000000000002';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_automatic_article_social_release WHERE article_id='c2000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Superseded match revision remains attested';
 END IF;
END $$;
UPDATE public.editorial_article_revisions SET workflow_status='published' WHERE id='c2000000-0000-4000-8000-000000000002';
UPDATE public.editorial_articles SET status='archived' WHERE id='c2000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_automatic_article_social_release WHERE article_id='c2000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Archived match article remains attested';
 END IF;
END $$;
ROLLBACK;
