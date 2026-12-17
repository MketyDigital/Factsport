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
