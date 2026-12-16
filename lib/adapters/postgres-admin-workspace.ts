import 'server-only';
import { withFactsportEditorialPostgres, isFactsportSocialReconciliationReady } from '@/lib/adapters/postgres-client';
import { isFactsportMediaVideoSchemaReady } from '@/lib/media/readiness';
import { canReleaseEditorial, decodeMediaRoles } from '@/lib/media/editorial-role-values.mjs';

// Used by authorized admin pages and the staging metadata-only smoke probe.
export function adminReadErrorCode(error: unknown, phase='workspace_read'): string {
  const code=error && typeof error==='object' && 'code' in error ? String(error.code) : '';
  if (/^[A-Z0-9]{5}$/.test(code)) return code;
  if (error instanceof Error && error.message==='Factsport editorial writer PostgreSQL binding is not configured') return 'binding_missing';
  if (['CONNECTION_ENDED','CONNECTION_CLOSED','CONNECT_TIMEOUT','CONNECTION_DESTROYED','ECONNRESET','ETIMEDOUT'].includes(code)) return 'db_'+code.toLowerCase();
  if (error instanceof TypeError) return phase+'_type_error';
  if (error instanceof RangeError) return phase+'_range_error';
  return phase+'_failed';
}

export function buildAdminNewsroomPayload(articles: Awaited<ReturnType<typeof loadAdminNewsroom>>,roles: string[]) {
  if (!Array.isArray(roles) || !Array.isArray(articles)) throw new TypeError('Invalid workspace data');
  return {ok:true,articles,canRelease:canReleaseEditorial(roles),canArchive:roles.some(role=>['publisher','media_admin'].includes(role))};
}

/** Staging diagnostic: fixed synthetic roles only, no user identities or grants. */
export async function verifyAdminNewsroomPayload() {
  const [row] = await withFactsportEditorialPostgres(sql=>sql`
    SELECT ARRAY['media_admin']::text[] AS legacy_roles,
      COALESCE(jsonb_agg(DISTINCT role_key),'[]'::jsonb)::text AS roles_json
    FROM (VALUES ('media_admin'::text)) AS sample(role_key)
  `);
  const roles=decodeMediaRoles(row?.roles_json);
  if (!roles || !canReleaseEditorial(roles)) throw new TypeError('Role transport invalid');
  const payload=buildAdminNewsroomPayload(await loadAdminNewsroom(),roles);
  // Verify the actual JSON response construction, not just the query.
  JSON.stringify(payload);
  return {legacyRoleTransport:Array.isArray(row.legacy_roles)?'array':typeof row.legacy_roles==='string'?'text':'other'};
}

export async function loadAdminNewsroom() {
  return await withFactsportEditorialPostgres(async sql => {
      const rows = await sql`
      SELECT a.id, a.origin, a.original_created_at::text AS original_created_at,
        CASE WHEN a.status='published' THEN a.slug ELSE NULL END AS published_slug,
        a.published_at::text AS published_at,
        COALESCE(r.snapshot->>'title', a.title) AS title,
        COALESCE(r.snapshot->>'slug', a.slug) AS slug,
        CASE WHEN r.snapshot IS NULL THEN a.excerpt ELSE r.snapshot->>'excerpt' END AS excerpt,
        COALESCE(r.snapshot->>'body_markdown', a.body_markdown) AS body_markdown,
        COALESCE(r.snapshot->>'category', a.category) AS category,
        CASE WHEN r.snapshot IS NULL THEN a.team_1_name ELSE r.snapshot->>'team_1_name' END AS team_1_name,
        CASE WHEN r.snapshot IS NULL THEN a.team_2_name ELSE r.snapshot->>'team_2_name' END AS team_2_name,
        CASE WHEN r.snapshot IS NULL THEN to_jsonb(a.tags) ELSE COALESCE(r.snapshot->'tags', '[]'::jsonb) END AS tags,
        a.status,
        COALESCE(r.workflow_status, a.review_status) AS review_status,
        r.workflow_status AS revision_status,
        COALESCE(r.id, published_revision.id) AS current_revision_id,
        CASE WHEN r.workflow_status='draft' THEN md5(r.snapshot::text) ELSE NULL END AS current_revision_snapshot_etag,
        COALESCE(revision_media.items, '[]'::jsonb) AS revision_media,
        COALESCE(recovered_artwork.items,'[]'::jsonb) AS recovered_artwork,
        COALESCE(article_sources.items, '[]'::jsonb) AS sources,
        r.review_comment,
        COALESCE((r.snapshot->>'is_headline')::boolean, a.is_headline) AS is_headline,
        COALESCE((r.snapshot->>'is_breaking')::boolean, a.is_breaking) AS is_breaking,
        CASE WHEN r.snapshot IS NULL THEN a.seo_title ELSE r.snapshot->>'seo_title' END AS seo_title,
        CASE WHEN r.snapshot IS NULL THEN a.seo_description ELSE r.snapshot->>'seo_description' END AS seo_description,
        CASE WHEN r.snapshot IS NULL THEN a.canonical_url ELSE r.snapshot->>'canonical_url' END AS canonical_url,
        COALESCE(r.snapshot->>'author_display_name', a.author_display_name) AS author_display_name,
        a.updated_at
      FROM public.editorial_articles a
      LEFT JOIN LATERAL (
        SELECT id, snapshot, workflow_status, review_comment, created_at
        FROM public.editorial_article_revisions
        WHERE article_id=a.id AND workflow_status IN ('draft','in_review','approved','rejected')
        ORDER BY revision_number DESC LIMIT 1
      ) r ON true
      LEFT JOIN LATERAL (
        SELECT id FROM public.editorial_article_revisions
        WHERE article_id=a.id AND workflow_status='published'
        ORDER BY revision_number DESC LIMIT 1
      ) published_revision ON true
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
          'placement', rm.placement,
          'position', rm.position,
          'remove_media', rm.remove_media,
          'media_id', m.id,
          'object_key', m.object_key,
          'content_type', m.content_type,
          'width', m.width,
          'height', m.height,
          'rights_status', m.rights_status,
          'rights_reference', m.rights_reference,
          'usage_expires_at', m.usage_expires_at,
          'source_url', m.source_url,
          'rights_ready', COALESCE(m.rights_status IN ('owned','licensed','editorial_exception') AND m.rights_reviewed_by IS NOT NULL AND m.rights_reviewed_at IS NOT NULL AND (m.usage_expires_at IS NULL OR m.usage_expires_at>now()) AND (rm.placement NOT IN ('hero','inline') OR NULLIF(btrim(m.alt_text),'') IS NOT NULL),false),
          'alt_text', m.alt_text,
          'attribution_text', m.attribution_text
        ) ORDER BY rm.placement, rm.position) AS items
        FROM public.editorial_article_revision_media rm
        LEFT JOIN public.media_assets m ON m.id = rm.media_id
        WHERE rm.revision_id = COALESCE(r.id, published_revision.id)
      ) revision_media ON true
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id',m.id,'object_key',m.object_key,'source_url',m.source_url,'rights_status',m.rights_status,'slot',split_part(m.object_key,'/',4)) ORDER BY m.object_key) AS items
        FROM public.media_assets m WHERE a.origin='imported' AND m.object_key LIKE 'editorial/legacy/'||replace(a.id::text,'-','')||'/%'
      ) recovered_artwork ON true
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
          'id', s.id,
          'source_title', s.source_title,
          'publisher', s.publisher,
          'canonical_url', s.canonical_url,
          'attribution_text', s.attribution_text,
          'rights_reference', s.rights_reference,
          'accessed_at', s.accessed_at
        ) ORDER BY s.created_at DESC) AS items
        FROM public.editorial_article_sources s
        WHERE s.article_id=a.id AND s.revision_id=COALESCE(r.id, published_revision.id)
      ) article_sources ON true
      ORDER BY CASE WHEN a.origin='imported' THEN 1 ELSE 0 END,
        CASE WHEN a.origin='imported' THEN a.original_created_at ELSE GREATEST(a.updated_at, COALESCE(r.created_at, a.updated_at)) END DESC NULLS LAST
      LIMIT 400
      `;
      if (!isFactsportMediaVideoSchemaReady() || rows.length === 0) {
        return rows.map(article => ({ ...article, revision_videos: [] }));
      }
      const revisionIds = rows.map(row => row.current_revision_id).filter(Boolean);
      const videoRows = revisionIds.length ? await sql`
        SELECT rv.revision_id,
          jsonb_agg(jsonb_build_object(
            'position', rv.position,
            'video_id', rv.video_id,
            'remove_video', rv.remove_video,
            'title', v.title,
            'upload_status', v.upload_status,
            'rights_status', v.rights_status,
            'rights_reference', v.rights_reference,
            'attribution_text', v.attribution_text,
            'usage_expires_at', v.usage_expires_at,
            'duration_seconds', v.duration_seconds
          ) ORDER BY rv.position) AS items
        FROM public.editorial_article_revision_videos rv
        LEFT JOIN public.media_video_assets v ON v.id=rv.video_id
        WHERE rv.revision_id = ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(revisionIds)}::text::jsonb) AS entries(value)))
        GROUP BY rv.revision_id
      ` : [];
      const videosByRevision = new Map(videoRows.map(row => [String(row.revision_id), row.items || []]));
      return rows.map(article => ({
        ...article,
        revision_videos: article.current_revision_id ? videosByRevision.get(String(article.current_revision_id)) || [] : [],
      }));
    });
}

export async function loadAdminSocial() {
  return await withFactsportEditorialPostgres(async sql => {
      const channels = await sql`
        SELECT id, channel_key, display_name, provider, is_enabled, supports_media, settings FROM public.media_social_channels
        ORDER BY display_name
      `;
      const publications = await sql`
        SELECT p.id, p.content_text, p.status, p.scheduled_at, p.published_at,
               p.provider_post_url, p.media_asset_ids, c.display_name, c.provider
        FROM public.media_social_publications p
        JOIN public.media_social_channels c ON c.id=p.channel_id
        ORDER BY p.created_at DESC LIMIT 100
      `;
      const reconciliations = isFactsportSocialReconciliationReady() ? await sql`
        SELECT * FROM public.media_social_operator_reconciliation
        ORDER BY started_at DESC LIMIT 30
      ` : [];
      return { channels, publications, reconciliations };
    });
}

export async function loadAdminSettings() {
  return await withFactsportEditorialPostgres(sql => sql`SELECT announcement_text, announcement_link, announcement_enabled FROM public.homepage_settings WHERE singleton = true LIMIT 1`);
}

export async function loadAdminAiSettings() {
  return await withFactsportEditorialPostgres(sql => sql`
      SELECT provider_id, api_base_url, model_alias, project_id,
             key_last4, is_active, updated_at::text
      FROM public.media_ai_provider_credentials
      ORDER BY is_active DESC, updated_at DESC
    `);
}

