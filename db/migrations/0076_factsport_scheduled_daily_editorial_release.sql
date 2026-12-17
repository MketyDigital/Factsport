-- Narrow system publication exception for validated scheduled daily articles.
-- No fabricated human reviewer, no social delivery authorization, no historical backfill.
BEGIN;
ALTER TABLE public.editorial_articles
 ADD COLUMN automatic_release_at timestamptz,
 ADD COLUMN automatic_review_pending boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT editorial_automatic_release_scope CHECK (
   automatic_release_at IS NULL OR (origin='automated' AND slug ~ '^(morning-football-preview|evening-football-roundup)-[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND review_status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND published_at=COALESCE(original_created_at,created_at))),
 ADD CONSTRAINT editorial_automatic_review_scope CHECK (NOT automatic_review_pending OR automatic_release_at IS NOT NULL),
 DROP CONSTRAINT editorial_publish_requires_human_review,
 ADD CONSTRAINT editorial_publish_requires_human_review CHECK (
 status<>'published' OR (published_at IS NOT NULL AND ((review_status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL) OR (origin='automated' AND automatic_release_at IS NOT NULL AND review_status='pending'))));
ALTER TABLE public.editorial_article_revisions
 ADD COLUMN automatic_release_at timestamptz,
 ADD COLUMN automatic_release_policy text,
 ADD CONSTRAINT editorial_revision_automatic_release_scope CHECK (
 (automatic_release_at IS NULL AND automatic_release_policy IS NULL) OR
 (automatic_release_at IS NOT NULL AND automatic_release_policy='factsport-daily-auto-release-v1' AND revision_number=1 AND snapshot->>'automatic_release_policy'='factsport-daily-auto-release-v1' AND workflow_status IN ('published','superseded') AND submitted_by IS NULL AND reviewed_by IS NULL AND public_media_policy_confirmed_by IS NULL)),
 DROP CONSTRAINT editorial_revision_review_timestamps,
 ADD CONSTRAINT editorial_revision_review_timestamps CHECK (
 (automatic_release_at IS NOT NULL AND workflow_status IN ('published','superseded') AND published_at IS NOT NULL)
 OR (
 (workflow_status NOT IN ('in_review','approved','published') OR (submitted_by IS NOT NULL AND submitted_at IS NOT NULL))
 AND (workflow_status NOT IN ('approved','published') OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
 AND (workflow_status<>'published' OR published_at IS NOT NULL))),
 DROP CONSTRAINT editorial_revision_published_requires_public_media_attestation,
 ADD CONSTRAINT editorial_revision_published_requires_public_media_attestation CHECK (
 workflow_status<>'published' OR automatic_release_at IS NOT NULL OR
 (public_media_policy_confirmed_by IS NOT NULL AND public_media_policy_confirmed_at IS NOT NULL AND public_media_policy_version IS NOT NULL));
CREATE OR REPLACE VIEW public.public_media_assets AS
SELECT DISTINCT m.object_key, m.content_type, m.byte_size, m.sha256,
       m.width, m.height, m.alt_text, m.attribution_text
FROM public.media_assets m
WHERE m.is_public = true
  AND m.rights_status NOT IN ('rejected','expired')
  AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
  AND NOT EXISTS (
    SELECT 1
    FROM public.media_asset_derivatives d
    JOIN public.media_assets source ON source.id=d.source_asset_id
    WHERE d.derivative_asset_id=m.id
      AND (
        source.rights_status IN ('rejected','expired')
        OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at <= now())
      )
  )
  AND (
    EXISTS (
      SELECT 1 FROM public.editorial_article_media am
      JOIN public.editorial_articles a ON a.id=am.article_id
      WHERE am.media_id=m.id AND a.status='published'
        AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending')) AND a.published_at <= now()
    )
    OR EXISTS (
      SELECT 1 FROM public.editorial_article_team_media tm
      JOIN public.editorial_articles a ON a.id=tm.article_id
      WHERE tm.media_id=m.id AND a.status='published'
        AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending')) AND a.published_at <= now()
    )
  );

CREATE OR REPLACE VIEW public.public_editorial_article_inline_media AS
SELECT a.id AS article_id, am.position, m.object_key, m.content_type,
       m.byte_size, m.width, m.height, m.alt_text, m.attribution_text
FROM public.editorial_article_media am
JOIN public.editorial_articles a ON a.id=am.article_id
JOIN public.media_assets m ON m.id=am.media_id
WHERE am.placement='inline'
  AND a.status='published' AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending'))
  AND a.published_at <= now()
  AND m.is_public=true
  AND m.rights_status NOT IN ('rejected','expired')
  AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
  AND NOT EXISTS (
    SELECT 1
    FROM public.media_asset_derivatives d
    JOIN public.media_assets source ON source.id=d.source_asset_id
    WHERE d.derivative_asset_id=m.id
      AND (
        source.rights_status IN ('rejected','expired')
        OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at <= now())
      )
  );

CREATE OR REPLACE VIEW public.public_editorial_articles AS
SELECT
  a.id, a.slug, a.title, a.excerpt, a.body_markdown, a.category, a.tags,
  a.is_headline, a.is_breaking, a.author_display_name,
  a.published_at, a.created_at, a.updated_at, a.canonical_url,
  hero.object_key AS hero_media_key,
  hero.content_type AS hero_media_content_type,
  hero.alt_text AS hero_media_alt_text,
  hero.attribution_text AS hero_media_attribution,
  a.origin, a.seo_title, a.seo_description, a.original_created_at, a.last_verified_at,
  a.team_1_name, a.team_2_name,
  team1.object_key AS team_1_logo_key,
  team2.object_key AS team_2_logo_key
FROM public.editorial_articles a
LEFT JOIN LATERAL (
  SELECT m.object_key, m.content_type, m.alt_text, m.attribution_text
  FROM public.editorial_article_media am
  JOIN public.media_assets m ON m.id=am.media_id
  WHERE am.article_id=a.id AND am.placement='hero'
    AND m.is_public=true AND m.rights_status NOT IN ('rejected','expired')
    AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
    AND NOT EXISTS (
      SELECT 1 FROM public.media_asset_derivatives d
      JOIN public.media_assets source ON source.id=d.source_asset_id
      WHERE d.derivative_asset_id=m.id AND (
        source.rights_status IN ('rejected','expired')
        OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at <= now())
      )
    )
  LIMIT 1
) hero ON true
LEFT JOIN LATERAL (
  SELECT m.object_key
  FROM public.editorial_article_team_media tm
  JOIN public.media_assets m ON m.id=tm.media_id
  WHERE tm.article_id=a.id AND tm.team_side='team_1'
    AND m.is_public=true AND m.rights_status NOT IN ('rejected','expired')
    AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
    AND NOT EXISTS (
      SELECT 1 FROM public.media_asset_derivatives d
      JOIN public.media_assets source ON source.id=d.source_asset_id
      WHERE d.derivative_asset_id=m.id AND (
        source.rights_status IN ('rejected','expired')
        OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at <= now())
      )
    )
  LIMIT 1
) team1 ON true
LEFT JOIN LATERAL (
  SELECT m.object_key
  FROM public.editorial_article_team_media tm
  JOIN public.media_assets m ON m.id=tm.media_id
  WHERE tm.article_id=a.id AND tm.team_side='team_2'
    AND m.is_public=true AND m.rights_status NOT IN ('rejected','expired')
    AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
    AND NOT EXISTS (
      SELECT 1 FROM public.media_asset_derivatives d
      JOIN public.media_assets source ON source.id=d.source_asset_id
      WHERE d.derivative_asset_id=m.id AND (
        source.rights_status IN ('rejected','expired')
        OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at <= now())
      )
    )
  LIMIT 1
) team2 ON true
WHERE a.status='published' AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending'))
  AND a.published_at <= now();

CREATE OR REPLACE VIEW public.public_editorial_article_videos AS
SELECT
  a.id AS article_id,
  v.id AS video_id,
  v.title,
  v.description,
  v.duration_seconds,
  v.width,
  v.height,
  v.thumbnail_url,
  v.attribution_text,
  v.playback_host,
  av.position
FROM public.editorial_article_videos av
JOIN public.editorial_articles a ON a.id = av.article_id
JOIN public.media_video_assets v ON v.id = av.video_id
WHERE a.status = 'published'
  AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending'))
  AND a.published_at <= now()
  AND v.upload_status = 'ready'
  AND v.signed_playback_required = true
  AND v.is_public = true
  AND v.rights_status NOT IN ('rejected','expired')
  AND (v.usage_expires_at IS NULL OR v.usage_expires_at > now());

CREATE OR REPLACE VIEW public.public_editorial_article_video_tokens AS
SELECT a.id AS article_id, v.id AS video_id, v.provider_video_id, v.playback_host
FROM public.editorial_article_videos av
JOIN public.editorial_articles a ON a.id = av.article_id
JOIN public.media_video_assets v ON v.id = av.video_id
WHERE a.status = 'published'
  AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending'))
  AND a.published_at <= now()
  AND v.upload_status = 'ready'
  AND v.signed_playback_required = true
  AND v.is_public = true
  AND v.rights_status NOT IN ('rejected','expired')
  AND (v.usage_expires_at IS NULL OR v.usage_expires_at > now());

CREATE OR REPLACE VIEW public.public_editorial_article_sources AS
SELECT
  s.id,
  s.article_id,
  s.source_title,
  s.publisher,
  s.canonical_url,
  s.attribution_text,
  s.accessed_at
FROM public.editorial_article_sources s
JOIN public.editorial_articles a ON a.id=s.article_id
JOIN public.editorial_article_revisions r
  ON r.id=s.revision_id AND r.article_id=s.article_id
WHERE a.status='published'
  AND ((a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) OR (a.origin='automated' AND a.automatic_release_at IS NOT NULL AND a.automatic_release_at<=now() AND a.review_status='pending'))
  AND a.published_at <= now()
  AND r.workflow_status='published'
  AND r.id = (
    SELECT latest.id
    FROM public.editorial_article_revisions latest
    WHERE latest.article_id=a.id AND latest.workflow_status='published'
    ORDER BY latest.revision_number DESC
    LIMIT 1
  )
  AND s.canonical_url ~* '^https?://'
  AND s.canonical_url !~* '^https?://[^/]*@';
-- public_social_article_release and public_social_media_assets are unchanged.
COMMIT;
