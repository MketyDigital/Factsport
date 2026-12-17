-- Owner-authorized optional editorial media metadata. No rights are inferred.
-- Preserve revocation, expiry, private storage and published-attachment gating.
BEGIN;
ALTER TABLE public.media_assets DROP CONSTRAINT media_rights_expiry,
 DROP CONSTRAINT media_public_rights_gate,
 ADD CONSTRAINT media_public_rights_gate CHECK (NOT is_public OR rights_status NOT IN ('rejected','expired'));
ALTER TABLE public.media_video_assets DROP CONSTRAINT media_video_rights_reference_required,
 DROP CONSTRAINT media_video_public_requires_ready_rights,
 ADD CONSTRAINT media_video_public_requires_ready_rights CHECK (
 NOT is_public OR (upload_status='ready' AND signed_playback_required AND rights_status NOT IN ('rejected','expired') AND (usage_expires_at IS NULL OR usage_expires_at>created_at) AND playback_host IS NOT NULL));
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
        AND a.review_status='approved' AND a.reviewed_by IS NOT NULL
        AND a.reviewed_at IS NOT NULL AND a.published_at <= now()
    )
    OR EXISTS (
      SELECT 1 FROM public.editorial_article_team_media tm
      JOIN public.editorial_articles a ON a.id=tm.article_id
      WHERE tm.media_id=m.id AND a.status='published'
        AND a.review_status='approved' AND a.reviewed_by IS NOT NULL
        AND a.reviewed_at IS NOT NULL AND a.published_at <= now()
    )
  );

CREATE OR REPLACE VIEW public.public_editorial_article_inline_media AS
SELECT a.id AS article_id, am.position, m.object_key, m.content_type,
       m.byte_size, m.width, m.height, m.alt_text, m.attribution_text
FROM public.editorial_article_media am
JOIN public.editorial_articles a ON a.id=am.article_id
JOIN public.media_assets m ON m.id=am.media_id
WHERE am.placement='inline'
  AND a.status='published' AND a.review_status='approved'
  AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL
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
WHERE a.status='published' AND a.review_status='approved'
  AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL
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
  AND a.review_status = 'approved'
  AND a.reviewed_by IS NOT NULL
  AND a.reviewed_at IS NOT NULL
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
  AND a.review_status = 'approved'
  AND a.reviewed_by IS NOT NULL
  AND a.reviewed_at IS NOT NULL
  AND a.published_at <= now()
  AND v.upload_status = 'ready'
  AND v.signed_playback_required = true
  AND v.is_public = true
  AND v.rights_status NOT IN ('rejected','expired')
  AND (v.usage_expires_at IS NULL OR v.usage_expires_at > now());
-- Social distribution is separate; its existing rights and confirmation gates stay intact.
COMMIT;
