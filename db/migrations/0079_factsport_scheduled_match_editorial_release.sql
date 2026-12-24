-- M487: explicit individual-match automatic release policy, no data backfill.
BEGIN;
ALTER TABLE public.editorial_articles DROP CONSTRAINT editorial_automatic_release_scope,
 ADD CONSTRAINT editorial_automatic_release_scope CHECK (
 automatic_release_at IS NULL OR (origin='automated' AND
 (slug ~ '^(morning-football-preview|evening-football-roundup)-[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{32}$')
 AND review_status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND published_at=COALESCE(original_created_at,created_at)));
ALTER TABLE public.editorial_article_revisions DROP CONSTRAINT editorial_revision_automatic_release_scope,
 ADD CONSTRAINT editorial_revision_automatic_release_scope CHECK (
 (automatic_release_at IS NULL AND automatic_release_policy IS NULL) OR
 (automatic_release_at IS NOT NULL AND automatic_release_policy IN ('factsport-daily-auto-release-v1','factsport-match-auto-release-v1') AND revision_number=1
 AND snapshot->>'automatic_release_policy'=automatic_release_policy AND workflow_status IN ('published','superseded') AND submitted_by IS NULL AND reviewed_by IS NULL AND public_media_policy_confirmed_by IS NULL));
ALTER TABLE public.media_social_publications DROP CONSTRAINT media_social_publications_automatic_content_scope,
 ADD CONSTRAINT media_social_publications_automatic_content_scope CHECK (
 automatic_content_policy IS NULL OR (auto_article_kind IS NOT NULL AND
 ((automatic_content_policy='factsport-daily-social-v1' AND auto_article_kind IN ('morning_preview','evening_roundup')) OR (automatic_content_policy='factsport-match-social-v1' AND auto_article_kind='news_article'))
 AND article_id IS NOT NULL AND article_revision_id IS NOT NULL AND public_content_confirmed_by IS NULL AND public_content_confirmed_at IS NULL AND created_by IS NULL)),
 DROP CONSTRAINT media_social_publications_public_delivery_requires_confirmation,
 ADD CONSTRAINT media_social_publications_public_delivery_requires_confirmation CHECK (
 status NOT IN ('scheduled','queued','publishing','published') OR (distribution_scope='public_media' AND ((public_content_confirmed_by IS NOT NULL AND public_content_confirmed_at IS NOT NULL) OR COALESCE(automatic_content_policy IN ('factsport-daily-social-v1','factsport-match-social-v1'),false))));
CREATE OR REPLACE VIEW public.public_social_article_release AS
 SELECT a.id AS article_id,r.id AS revision_id
 FROM public.editorial_articles a
 JOIN LATERAL (
  SELECT id,reviewed_by,reviewed_at,published_at,public_media_policy_confirmed_by,public_media_policy_confirmed_at,public_media_policy_version,automatic_release_at,automatic_release_policy
  FROM public.editorial_article_revisions WHERE article_id=a.id AND workflow_status='published'
  ORDER BY revision_number DESC LIMIT 1
 ) r ON true
 WHERE a.status='published' AND a.published_at<=now() AND r.published_at<=now() AND (
 (a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL
 AND r.reviewed_by IS NOT NULL AND r.reviewed_at IS NOT NULL
 AND r.public_media_policy_confirmed_by IS NOT NULL AND r.public_media_policy_confirmed_at IS NOT NULL AND r.public_media_policy_version IS NOT NULL)
 OR (a.origin='automated' AND a.review_status='pending' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now()
 AND r.automatic_release_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.media_ai_generation_runs g WHERE g.article_id=a.id AND g.revision_id=r.id AND g.status='draft_created' AND jsonb_array_length(g.claim_source_refs)>0 AND (
 (r.automatic_release_policy='factsport-daily-auto-release-v1' AND g.task IN ('editorial-preview','results-roundup') AND g.subject_key ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}
 AND g.source_snapshot->>'automaticReleasePolicy'='factsport-daily-auto-release-v1')
 OR (r.automatic_release_policy='factsport-match-auto-release-v1' AND g.task IN ('editorial-preview','match-analysis') AND g.subject_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
 AND a.slug=(CASE WHEN g.task='editorial-preview' THEN 'ai-match-preview-' ELSE 'ai-match-analysis-' END)||replace(g.subject_key,'-','') AND g.source_snapshot->>'automaticReleasePolicy'='factsport-match-auto-release-v1')))));

CREATE VIEW public.public_automatic_match_social_release AS
 SELECT a.id AS article_id,r.id AS revision_id,'news_article'::text AS kind
 FROM public.editorial_articles a JOIN public.editorial_article_revisions r ON r.article_id=a.id
 JOIN public.media_ai_generation_runs g ON g.article_id=a.id AND g.revision_id=r.id
 WHERE a.status='published' AND a.origin='automated' AND a.review_status='pending'
 AND a.published_at<=now() AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now()
 AND r.workflow_status='published' AND r.published_at<=now() AND r.automatic_release_at IS NOT NULL AND r.automatic_release_policy='factsport-match-auto-release-v1'
 AND r.id=(SELECT latest.id FROM public.editorial_article_revisions latest WHERE latest.article_id=a.id AND latest.workflow_status='published' ORDER BY revision_number DESC LIMIT 1)
 AND g.status='draft_created' AND g.task IN ('editorial-preview','match-analysis') AND g.subject_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND a.slug=(CASE WHEN g.task='editorial-preview' THEN 'ai-match-preview-' ELSE 'ai-match-analysis-' END)||replace(g.subject_key,'-','')
 AND g.source_snapshot->>'automaticReleasePolicy'='factsport-match-auto-release-v1' AND jsonb_array_length(g.claim_source_refs)>0;
REVOKE ALL ON public.public_automatic_match_social_release FROM PUBLIC,factsport_v2_reader;
GRANT SELECT ON public.public_automatic_match_social_release TO factsport_v2_editorial_writer,factsport_v2_social_dispatcher;
COMMIT;
