-- Exercise actual reader/writer privileges and publication constraints, rolled back.
BEGIN;
SET LOCAL ROLE factsport_v2_editorial_writer;
INSERT INTO public.editorial_articles(id,slug,title,body_markdown,origin,status,review_status,created_at)
 VALUES('c1000000-0000-4000-8000-000000000001','morning-football-preview-2026-12-01','Daily preview test fixture','Substantive test content.','automated','draft','pending',now()-interval '1 day');
INSERT INTO public.editorial_article_revisions(id,article_id,revision_number,snapshot,workflow_status)
 VALUES('c1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000001',1,'{"automatic_release_policy":"factsport-daily-auto-release-v1"}'::jsonb,'draft');
INSERT INTO public.media_assets(id,object_key,media_kind,content_type,byte_size,rights_status,is_public)
 VALUES('c1000000-0000-4000-8000-000000000003','editorial/generated/ci-daily-cover','image','image/png',100,'pending',false);
INSERT INTO public.editorial_article_media(article_id,media_id,placement,position)
 VALUES('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003','hero',0);
UPDATE public.media_assets SET is_public=true WHERE id='c1000000-0000-4000-8000-000000000003';
DO $check$
BEGIN
 BEGIN
  UPDATE public.editorial_articles SET status='published',published_at=created_at WHERE id='c1000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'Unauthenticated publication was accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END
$check$;
UPDATE public.editorial_article_revisions SET workflow_status='published',published_at=now(),automatic_release_at=now(),automatic_release_policy='factsport-daily-auto-release-v1'
 WHERE id='c1000000-0000-4000-8000-000000000002';
UPDATE public.editorial_articles SET status='published',published_at=created_at,automatic_release_at=now(),automatic_review_pending=true
 WHERE id='c1000000-0000-4000-8000-000000000001';
INSERT INTO public.editorial_article_sources(article_id,revision_id,source_title,canonical_url)
 VALUES('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','Fixture','https://factsport.com/match/c1000000-0000-4000-8000-000000000004');
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM public.public_social_article_release WHERE article_id='c1000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Automatic website release granted social delivery eligibility';
 END IF;
 BEGIN
  UPDATE public.media_assets SET rights_status='rejected' WHERE id='c1000000-0000-4000-8000-000000000003';
  RAISE EXCEPTION 'Withdrawn public asset accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END
$check$;
INSERT INTO public.media_ai_generation_runs(run_key,task,subject_key,source_fingerprint,status,source_snapshot,claim_source_refs,article_id,revision_id,completed_at)
 VALUES('media-ai:editorial-preview:daily-2026-12-01','editorial-preview','daily-2026-12-01',repeat('a',64),'draft_created','{"automaticReleasePolicy":"factsport-daily-auto-release-v1"}'::jsonb,'[{"paragraph":1}]'::jsonb,'c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002',now());
DO $check$
DECLARE channel uuid; publication uuid;
BEGIN
 SELECT id INTO channel FROM public.media_social_channels WHERE channel_key='buf_x1';
 IF channel IS NULL THEN RAISE EXCEPTION 'Expected X slot absent'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_automatic_daily_social_release WHERE article_id='c1000000-0000-4000-8000-000000000001' AND revision_id='c1000000-0000-4000-8000-000000000002' AND kind='morning_preview') THEN RAISE EXCEPTION 'Validated system release absent'; END IF;
 BEGIN
 INSERT INTO public.media_social_publications(article_id,article_revision_id,auto_article_kind,channel_id,content_text,status,scheduled_at,idempotency_key)
 VALUES('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','morning_preview',channel,'No attestation','scheduled',now(),'ci-denied-unattested');
 RAISE EXCEPTION 'Unattested social post accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 INSERT INTO public.media_social_publications(article_id,article_revision_id,auto_article_kind,channel_id,content_text,status,scheduled_at,idempotency_key,automatic_content_policy)
 VALUES('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','morning_preview',channel,'Validated summary','scheduled',now(),'ci-system-share','factsport-daily-social-v1') RETURNING id INTO publication;
 INSERT INTO public.media_social_outbox(publication_id,status,available_at) VALUES(publication,'pending',now());
END
$check$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_social_dispatcher;
DO $check$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.public_automatic_daily_social_release WHERE article_id='c1000000-0000-4000-8000-000000000001' AND kind='morning_preview') THEN RAISE EXCEPTION 'Dispatcher cannot read system release'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.media_social_publications WHERE idempotency_key='ci-system-share' AND automatic_content_policy='factsport-daily-social-v1' AND public_content_confirmed_by IS NULL) THEN RAISE EXCEPTION 'System share missing'; END IF;
END
$check$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_reader;
DO $check$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.public_editorial_articles WHERE id='c1000000-0000-4000-8000-000000000001' AND published_at=created_at AND hero_media_key='editorial/generated/ci-daily-cover') THEN
  RAISE EXCEPTION 'Automatic article/optional metadata cover not publicly readable at creation date';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_media_assets WHERE object_key='editorial/generated/ci-daily-cover') THEN RAISE EXCEPTION 'Attached public image missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_editorial_article_sources WHERE article_id='c1000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Public source missing'; END IF;
END
$check$;
RESET ROLE;
SET LOCAL ROLE factsport_v2_editorial_writer;
UPDATE public.media_assets SET rights_status='rejected',is_public=false WHERE id='c1000000-0000-4000-8000-000000000003';
UPDATE public.editorial_articles SET automatic_review_pending=false WHERE id='c1000000-0000-4000-8000-000000000001';
RESET ROLE;
SET LOCAL ROLE factsport_v2_reader;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM public.public_media_assets WHERE object_key='editorial/generated/ci-daily-cover') THEN RAISE EXCEPTION 'Withdrawn asset remains public'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.public_editorial_articles WHERE id='c1000000-0000-4000-8000-000000000001' AND hero_media_key IS NULL) THEN RAISE EXCEPTION 'Article missing after asset withdrawal'; END IF;
END
$check$;
RESET ROLE;
ROLLBACK;
