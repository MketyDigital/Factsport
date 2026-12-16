'use server';

import { revalidatePath } from 'next/cache';
import { env } from 'cloudflare:workers';
import { withFactsportEditorialPostgres, isFactsportSocialDispatchReady, isFactsportSocialChannelReady, isFactsportSocialMediaProviderReady, type FactsportSocialProvider } from '@/lib/adapters/postgres-client';
import { planDailyArticleShares } from '@/lib/media/daily-article-social.mjs';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { inspectPublicMediaArticle, PUBLIC_MEDIA_POLICY_VERSION } from '@/lib/public-media-content-policy';
import { isFactsportStreamVideoReady } from '@/lib/media/cloudflare-stream';
import { createConfiguredAiProvider } from '@/lib/adapters/ai-provider';
import { canPublishEditorialRevision } from '@/lib/media/editorial-release-policy.mjs';

type EditorialInput = {
  id?: string; title: string; slug: string; excerpt?: string; bodyMarkdown: string;
  category: string; team1Name?: string; team2Name?: string; tags?: string[]; seoTitle?: string; seoDescription?: string;
  canonicalUrl?: string; authorDisplayName?: string; isHeadline?: boolean; isBreaking?: boolean;
};
type ActionResult<T = undefined> = { success: true; data?: T } | { success: false; error: string };
const cleanText = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const validSlug = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

function safeHttpUrl(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  let parsed: URL;
  try { parsed = new URL(value.trim()); } catch { throw new Error('Enter a complete HTTP or HTTPS URL, including https://.'); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Only HTTP or HTTPS URLs are allowed.');
  if (parsed.username || parsed.password) throw new Error('Source URLs cannot contain embedded credentials.');
  return parsed.toString();
}

// Validate the source records behind sanctioned public article video embeds.
// Rights references are private records, never serialized into the article.
function externalVideoCanonicalUrls(body: string): string[] {
  const urls = new Set<string>();
  const iframes = body.match(/<iframe\b[^>]*>/gi) || [];
  for (const iframe of iframes) {
    const src = iframe.match(/\bsrc\s*=\s*(["'])(.*?)\1/i);
    if (!src) continue; // The public Markdown sanitizer drops malformed embeds.
    let url: URL;
    try { url = new URL(src[2]); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    if (['www.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
      const id = url.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})$/);
      if (id) urls.add('https://www.youtube.com/watch?v=' + id[1]);
    } else if (url.hostname === 'player.vimeo.com') {
      const id = url.pathname.match(/^\/video\/([0-9]+)$/);
      if (id) urls.add('https://vimeo.com/' + id[1]);
    }
  }
  return Array.from(urls);
}

function assertExternalVideoSourceRights(
  body: string, sources: ReadonlyArray<{ canonical_url?: unknown; attribution_text?: unknown; rights_reference?: unknown }>
) {
  for (const canonicalUrl of externalVideoCanonicalUrls(body)) {
    if (!sources.some(source => source.canonical_url === canonicalUrl &&
        typeof source.attribution_text === 'string' && Boolean(source.attribution_text.trim()) &&
        typeof source.rights_reference === 'string' && Boolean(source.rights_reference.trim()))) {
      throw new Error('An external video requires a matching source, public attribution and private rights reference on this editorial revision.');
    }
  }
}

function revalidateEditorial(slugs: string[] = []) {
  for (const path of ['/admin/news','/','/news','/sitemap.xml',...slugs.filter(validSlug).map(slug=>'/news/'+slug)]) {
    try { revalidatePath(path); } catch { console.warn('Editorial cache refresh unavailable'); }
  }
}
function safeEditorialError(error: unknown, fallback: string) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code || '') : '';
  if (/^[0-9A-Z]{5}$/.test(code)) {
    if (code === '23505') return 'A record with this identifier already exists. If saving a draft, choose a different URL slug.';
    return fallback + ' (database diagnostic: ' + code + ').';
  }
  return error instanceof Error ? error.message : fallback;
}

export async function saveEditorialDraft(input: EditorialInput): Promise<ActionResult<{ id: string; revisionId: string; revisionNumber: number }>> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  try {
    const title = cleanText(input?.title, 240);
    const slug = cleanText(input?.slug, 180);
    const body = typeof input?.bodyMarkdown === 'string' ? input.bodyMarkdown : '';
    const category = cleanText(input?.category, 80) || 'Football';
    const tags = Array.isArray(input?.tags) ? Array.from(new Set(input.tags.map(tag => cleanText(tag, 48)).filter(Boolean))).slice(0, 24) : [];
    if (title.length < 5) return { success: false, error: 'Headline must contain at least 5 characters.' };
    if (!validSlug(slug)) return { success: false, error: 'Use a lowercase, hyphen-separated article slug.' };
    if (body.length > 100000) return { success: false, error: 'Article body is too large.' };

    let canonicalUrl: string | null;
    try { canonicalUrl = safeHttpUrl(input.canonicalUrl); } catch { return { success:false,error:'Canonical URL is optional. Leave it blank for your own Factsport article, or enter the full original HTTPS URL.' }; }
    const author = cleanText(input.authorDisplayName,120) || 'FactSport Desk';
    if (author.length < 2) return {success:false,error:'Author display name must contain at least 2 characters.'};
    const snapshot = {
      title, slug, excerpt: cleanText(input.excerpt, 500) || null, body_markdown: body,
      category, team_1_name: cleanText(input.team1Name, 120) || null,
      team_2_name: cleanText(input.team2Name, 120) || null, tags, seo_title: cleanText(input.seoTitle, 240) || null,
      seo_description: cleanText(input.seoDescription, 320) || null,
      canonical_url: canonicalUrl,
      author_display_name: author,
      is_headline: Boolean(input.isHeadline), is_breaking: Boolean(input.isBreaking),
    };

    const saved = await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;

      let articleId = input.id || null;
      let currentStatus = 'draft';
      let previousRevisionId: string | null = null;
      if (articleId) {
        const rows = await tx`SELECT id, status FROM public.editorial_articles WHERE id=${articleId}::uuid FOR UPDATE`;
        if (!rows[0] || rows[0].status === 'archived') throw new Error('Article was not found or has been archived.');
        currentStatus = rows[0].status;
        const previousRevision = await tx`
          SELECT id FROM public.editorial_article_revisions
          WHERE article_id=${articleId}::uuid AND workflow_status IN ('draft','in_review','approved','rejected')
          ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
        `;
        previousRevisionId = previousRevision[0]?.id || null;
        // Published content is immutable until its replacement revision is approved.
        if (currentStatus !== 'published') {
          await tx`
            UPDATE public.editorial_articles SET
              title=${snapshot.title}, slug=${snapshot.slug}, excerpt=${snapshot.excerpt},
              body_markdown=${snapshot.body_markdown}, category=${snapshot.category},
              team_1_name=${snapshot.team_1_name}, team_2_name=${snapshot.team_2_name}, tags=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(snapshot.tags || [])}::text::jsonb)),
              seo_title=${snapshot.seo_title}, seo_description=${snapshot.seo_description},
              canonical_url=${snapshot.canonical_url}, author_display_name=${snapshot.author_display_name},
              is_headline=${snapshot.is_headline}, is_breaking=${snapshot.is_breaking},
              status='draft', review_status='pending', reviewed_by=NULL, reviewed_at=NULL,
              published_at=NULL, updated_by=${actorId}::uuid, updated_at=now()
            WHERE id=${articleId}::uuid
          `;
        }
        await tx`
          UPDATE public.editorial_article_revisions SET workflow_status='superseded'
          WHERE article_id=${articleId}::uuid AND workflow_status IN ('draft','in_review','approved')
        `;
      } else {
        const rows = await tx`
          INSERT INTO public.editorial_articles (
            title, slug, excerpt, body_markdown, category, team_1_name, team_2_name, tags, seo_title, seo_description,
            canonical_url, author_display_name, is_headline, is_breaking, status, review_status,
            origin, created_by, updated_by
          ) VALUES (
            ${snapshot.title}, ${snapshot.slug}, ${snapshot.excerpt}, ${snapshot.body_markdown},
            ${snapshot.category}, ${snapshot.team_1_name}, ${snapshot.team_2_name}, ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(snapshot.tags || [])}::text::jsonb)), ${snapshot.seo_title}, ${snapshot.seo_description},
            ${snapshot.canonical_url}, ${snapshot.author_display_name}, ${snapshot.is_headline},
            ${snapshot.is_breaking}, 'draft', 'pending', 'manual', ${actorId}::uuid, ${actorId}::uuid
          ) RETURNING id
        `;
        articleId = rows[0].id;
      }

      const revisions = await tx`SELECT COALESCE(MAX(revision_number), 0)::integer AS current FROM public.editorial_article_revisions WHERE article_id=${articleId}::uuid`;
      const newRevision = await tx`
        INSERT INTO public.editorial_article_revisions
          (article_id, revision_number, snapshot, changed_by, change_note, workflow_status)
        VALUES (
          ${articleId}::uuid, ${Number(revisions[0].current) + 1},
          ${JSON.stringify(snapshot)}::text::jsonb, ${actorId}::uuid, 'Editorial revision saved', 'draft'
        ) RETURNING id
      `;
      if (previousRevisionId) {
        await tx`
          INSERT INTO public.editorial_article_revision_media
            (revision_id, placement, position, media_id, remove_media, updated_at)
          SELECT ${newRevision[0].id}::uuid, placement, position, media_id, remove_media, now()
          FROM public.editorial_article_revision_media
          WHERE revision_id=${previousRevisionId}::uuid
          ON CONFLICT (revision_id, placement, position) DO NOTHING
        `;
      }
      else if (currentStatus === 'published') {
        await tx`
          INSERT INTO public.editorial_article_revision_media
            (revision_id, placement, position, media_id, remove_media, updated_at)
          SELECT ${newRevision[0].id}::uuid, 'hero', 0, media_id, false, now()
          FROM public.editorial_article_media
          WHERE article_id=${articleId}::uuid AND placement='hero'
          UNION ALL
          SELECT ${newRevision[0].id}::uuid, 'inline', position, media_id, false, now()
          FROM public.editorial_article_media
          WHERE article_id=${articleId}::uuid AND placement='inline'
          UNION ALL
          SELECT ${newRevision[0].id}::uuid, team_side, 0, media_id, false, now()
          FROM public.editorial_article_team_media
          WHERE article_id=${articleId}::uuid
          ON CONFLICT (revision_id, placement, position) DO NOTHING
        `;
      }
      if (previousRevisionId) {
        await tx`
          INSERT INTO public.editorial_article_revision_videos
            (revision_id, position, video_id, remove_video, updated_at)
          SELECT ${newRevision[0].id}::uuid, position, video_id, remove_video, now()
          FROM public.editorial_article_revision_videos
          WHERE revision_id=${previousRevisionId}::uuid
          ON CONFLICT (revision_id, position) DO NOTHING
        `;
      } else if (currentStatus === 'published') {
        await tx`
          INSERT INTO public.editorial_article_revision_videos
            (revision_id, position, video_id, remove_video, updated_at)
          SELECT ${newRevision[0].id}::uuid, position, video_id, false, now()
          FROM public.editorial_article_videos
          WHERE article_id=${articleId}::uuid
          ON CONFLICT (revision_id, position) DO NOTHING
        `;
      }
      if (previousRevisionId) {
        await tx`
          INSERT INTO public.editorial_article_sources
            (article_id, revision_id, source_title, publisher, canonical_url, attribution_text, rights_reference, accessed_at)
          SELECT article_id, ${newRevision[0].id}::uuid, source_title, publisher,
                 canonical_url, attribution_text, rights_reference, accessed_at
          FROM public.editorial_article_sources
          WHERE revision_id=${previousRevisionId}::uuid
        `;
      } else if (currentStatus === 'published') {
        await tx`
          INSERT INTO public.editorial_article_sources
            (article_id, revision_id, source_title, publisher, canonical_url, attribution_text, rights_reference, accessed_at)
          SELECT article_id, ${newRevision[0].id}::uuid, source_title, publisher,
                 canonical_url, attribution_text, rights_reference, accessed_at
          FROM public.editorial_article_sources
          WHERE revision_id=(
            SELECT id FROM public.editorial_article_revisions
            WHERE article_id=${articleId}::uuid AND workflow_status='published'
            ORDER BY revision_number DESC LIMIT 1
          )
        `;
      }
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id, details)
        VALUES (${actorId}::uuid, 'draft_saved', ${articleId}::uuid, ${newRevision[0].id}::uuid,
          ${JSON.stringify({ title: snapshot.title, slug: snapshot.slug })}::text::jsonb)
      `;
      return {id: String(articleId), revisionId: String(newRevision[0].id), revisionNumber: Number(revisions[0].current)+1};
    }));
    revalidateEditorial();
    return { success: true, data: saved };
  } catch (error) {
    console.error('Editorial draft save failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to save article.') };
  }
}

export async function submitEditorialForReview(articleId: string): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId)) return { success: false, error: 'Invalid article identifier.' };
  try {
    await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;

      const articles = await tx`SELECT id, status FROM public.editorial_articles WHERE id=${articleId}::uuid FOR UPDATE`;
      if (!articles.length || articles[0].status === 'archived') throw new Error('Article is unavailable.');
      const revisions = await tx`
        SELECT id, snapshot::text AS snapshot_text FROM public.editorial_article_revisions
        WHERE article_id=${articleId}::uuid AND workflow_status='draft'
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      if (!revisions.length) throw new Error('Save a new draft revision before submitting for review.');
      const reviewSnapshot = JSON.parse(revisions[0].snapshot_text);
      const reviewSources = await tx`
        SELECT canonical_url, attribution_text, rights_reference
        FROM public.editorial_article_sources WHERE revision_id=${revisions[0].id}::uuid
      `;
      assertExternalVideoSourceRights(String(reviewSnapshot.body_markdown || ''), reviewSources);

      await tx`
        UPDATE public.editorial_article_revisions SET
          workflow_status='in_review', submitted_by=${actorId}::uuid, submitted_at=now()
        WHERE id=${revisions[0].id}::uuid
      `;
      if (articles[0].status !== 'published') {
        await tx`UPDATE public.editorial_articles SET status='in_review', review_status='pending', updated_at=now() WHERE id=${articleId}::uuid`;
      }
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id)
        VALUES (${actorId}::uuid, 'submitted_for_review', ${articleId}::uuid, ${revisions[0].id}::uuid)
      `;
    }));
    revalidateEditorial(); revalidatePath('/admin/social'); return { success: true };
  } catch (error) {
    return { success: false, error: safeEditorialError(error, 'Unable to submit article.') };
  }
}

export async function approveEditorialRevision(articleId: string, revisionId: string, humanReviewConfirmed: boolean, comment?: string): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('review');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId)) return { success: false, error: 'Invalid article identifier.' };
  if (!/^[0-9a-f-]{36}$/i.test(revisionId) || humanReviewConfirmed !== true) return {success:false,error:'Confirm human review of the exact saved revision.'};
  const reviewComment = typeof comment === 'string' ? comment.trim().slice(0, 2000) : '';
  try {
    await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;
      const articles = await tx`SELECT id, status, origin FROM public.editorial_articles WHERE id=${articleId}::uuid FOR UPDATE`;
      if (!articles.length || articles[0].status === 'archived') throw new Error('Article is unavailable.');
      const revisions = await tx`
        SELECT id, workflow_status, changed_by, submitted_by, snapshot::text AS snapshot_text FROM public.editorial_article_revisions
        WHERE article_id=${articleId}::uuid AND workflow_status IN ('draft','in_review')
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      const revision = revisions[0];
      if (!revision || String(revision.id) !== revisionId) throw new Error('The saved revision changed. Reopen it before approval.');
      const snapshot = JSON.parse(revision.snapshot_text);
      if (!String(snapshot.body_markdown || '').trim()) throw new Error('Add article content before approval.');
      const sources = await tx`SELECT canonical_url, attribution_text, rights_reference FROM public.editorial_article_sources WHERE revision_id=${revision.id}::uuid`;
      assertExternalVideoSourceRights(String(snapshot.body_markdown || ''), sources);
      if (revision.workflow_status === 'draft') {
        await tx`UPDATE public.editorial_article_revisions SET workflow_status='in_review', submitted_by=${actorId}::uuid, submitted_at=now() WHERE id=${revision.id}::uuid`;
        if (articles[0].status !== 'published') await tx`UPDATE public.editorial_articles SET status='in_review', review_status='pending', updated_at=now() WHERE id=${articleId}::uuid`;
        await tx`INSERT INTO public.media_editorial_audit_events (actor_user_id,action,article_id,revision_id) VALUES (${actorId}::uuid,'submitted_for_review',${articleId}::uuid,${revision.id}::uuid)`;
      }
      await tx`
        UPDATE public.editorial_article_revisions SET
          workflow_status='approved', reviewed_by=${actorId}::uuid, reviewed_at=now(), review_comment=${reviewComment || null}
        WHERE id=${revision.id}::uuid
      `;
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id, details)
        VALUES (${actorId}::uuid, 'review_approved', ${articleId}::uuid, ${revision.id}::uuid,
          ${JSON.stringify({ comment: reviewComment || null, humanReviewConfirmed: true, origin: articles[0].origin })}::text::jsonb)
      `;
    }));
    revalidateEditorial(); return { success: true };
  } catch (error) {
    console.error('Editorial review approval failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to approve revision.') };
  }
}

export async function rejectEditorialRevision(articleId: string, comment: string, expectedRevisionId: string): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('review');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId)) return { success: false, error: 'Invalid article identifier.' };
  if (!/^[0-9a-f-]{36}$/i.test(expectedRevisionId)) return {success:false,error:'Select the exact saved revision.'};
  const reviewComment = typeof comment === 'string' ? comment.trim().slice(0, 2000) : '';
  if (reviewComment.length < 5) return { success: false, error: 'Add a review note explaining the requested changes (at least 5 characters).' };
  try {
    await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;
      const articles = await tx`SELECT id, status FROM public.editorial_articles WHERE id=${articleId}::uuid FOR UPDATE`;
      if (!articles.length || articles[0].status === 'archived') throw new Error('Article is unavailable.');
      const revisions = await tx`
        SELECT id, changed_by, submitted_by FROM public.editorial_article_revisions
        WHERE article_id=${articleId}::uuid AND workflow_status IN ('draft','in_review')
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      const revision = revisions[0];
      if (!revision || String(revision.id)!==expectedRevisionId) throw new Error('The saved revision changed. Reopen it before requesting changes.');
      await tx`
        UPDATE public.editorial_article_revisions SET
          workflow_status='rejected', reviewed_by=${actorId}::uuid,
          reviewed_at=now(), review_comment=${reviewComment}
        WHERE id=${revision.id}::uuid
      `;
      if (articles[0].status !== 'published') {
        await tx`
          UPDATE public.editorial_articles SET status='draft', review_status='rejected',
            reviewed_by=${actorId}::uuid, reviewed_at=now(), updated_at=now()
          WHERE id=${articleId}::uuid
        `;
      }
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id, details)
        VALUES (${actorId}::uuid, 'review_rejected', ${articleId}::uuid, ${revision.id}::uuid,
          ${JSON.stringify({ comment: reviewComment })}::text::jsonb)
      `;
    }));
    revalidateEditorial(); return { success: true };
  } catch (error) {
    return { success: false, error: safeEditorialError(error, 'Unable to reject revision.') };
  }
}

export async function publishApprovedEditorial(articleId: string, publicContentConfirmed: boolean, expectedRevisionId: string): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('publish');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId)) return { success: false, error: 'Invalid article identifier.' };
  if (!/^[0-9a-f-]{36}$/i.test(expectedRevisionId)) return {success:false,error:'Select the exact saved revision before publishing.'};
  if (publicContentConfirmed !== true) return { success: false, error: 'Confirm the public Media content policy before publishing.' };
  try {
    const slugs=await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;
      const articles = await tx`SELECT id, status, origin, slug, original_created_at::text AS original_created_at FROM public.editorial_articles WHERE id=${articleId}::uuid FOR UPDATE`;
      if (!articles.length || articles[0].status === 'archived') throw new Error('Article is unavailable.');
      if (articles[0].origin==='imported' && (!articles[0].original_created_at || !Number.isFinite(Date.parse(articles[0].original_created_at)) || Date.parse(articles[0].original_created_at)>Date.now())) throw new Error('Legacy article needs a valid original date before archive publication.');
      const revisions = await tx`
        SELECT id, workflow_status, changed_by, submitted_by, reviewed_by, snapshot::text AS snapshot_text
        FROM public.editorial_article_revisions
        WHERE article_id=${articleId}::uuid AND workflow_status IN ('draft','in_review','approved','rejected')
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      const revision = revisions[0];
      if (!revision || String(revision.id) !== expectedRevisionId) throw new Error('The saved revision changed. Reopen it before publishing.');
      if (!canPublishEditorialRevision(articles[0].origin,revision.workflow_status,Boolean(revision.reviewed_by))) {
        throw new Error('Scheduled AI or other non-human-origin content requires explicit human approval before publishing.');
      }
      const directHumanRelease = revision.workflow_status !== 'approved';
      const reviewerId = directHumanRelease ? actorId : revision.reviewed_by;
      const snapshot = JSON.parse(revision.snapshot_text);
      if (!String(snapshot.body_markdown || '').trim()) throw new Error('Add article content before publishing.');
      const publishSources = await tx`
        SELECT canonical_url, attribution_text, rights_reference
        FROM public.editorial_article_sources WHERE revision_id=${revision.id}::uuid
      `;
      assertExternalVideoSourceRights(String(snapshot.body_markdown || ''), publishSources);

      const contentPolicy = inspectPublicMediaArticle(snapshot);
      if (!contentPolicy.eligible) throw new Error('This revision contains betting promotion, affiliate links or private Prediction content and cannot be published on public Media.');
      const revisionMedia = await tx`
        SELECT placement, position, media_id, remove_media
        FROM public.editorial_article_revision_media
        WHERE revision_id=${revision.id}::uuid FOR UPDATE
      `;
      const revisionVideos = await tx`
        SELECT position, video_id, remove_video
        FROM public.editorial_article_revision_videos
        WHERE revision_id=${revision.id}::uuid FOR UPDATE
      `;
      if (revisionVideos.some(video => video.video_id && !video.remove_video) && !isFactsportStreamVideoReady()) {
        throw new Error('Cloudflare Stream playback is not ready in this environment. Video publication is blocked.');
      }
      const existingVideoIds = await tx`
        SELECT video_id FROM public.editorial_article_videos
        WHERE article_id=${articleId}::uuid
      `;
      for (const videoAttachment of revisionVideos) {
        const videoId = videoAttachment.video_id as string | null;
        if (videoId && !videoAttachment.remove_video) {
          const approvedVideo = await tx`
            SELECT id, title, description FROM public.media_video_assets
            WHERE id=${videoId}::uuid AND upload_status='ready'
              AND rights_status IN ('owned','licensed','editorial_exception')
              AND rights_reviewed_by IS NOT NULL AND rights_reviewed_at IS NOT NULL
              AND (usage_expires_at IS NULL OR usage_expires_at > now())
              AND playback_host IS NOT NULL
            FOR SHARE
          `;
          if (!approvedVideo.length) throw new Error('A revision video is not processed or no longer has valid rights approval. Publishing is blocked.');
          const videoPolicy = inspectPublicMediaArticle({
            ...snapshot,
            body_markdown: [snapshot.body_markdown, approvedVideo[0].title, approvedVideo[0].description || ''].join('\n'),
          });
          if (!videoPolicy.eligible) throw new Error('Video title or description contains content that is not eligible for public Media publication.');
        }
      }
      for (const attachment of revisionMedia) {
        const mediaId = attachment.media_id as string | null;
        if (mediaId && !attachment.remove_media) {
          const approvedAsset = await tx`
            SELECT id, alt_text FROM public.media_assets
            WHERE id=${mediaId}::uuid AND media_kind='image'
              AND rights_status IN ('owned', 'licensed', 'editorial_exception')
              AND rights_reviewed_by IS NOT NULL AND rights_reviewed_at IS NOT NULL
              AND (usage_expires_at IS NULL OR usage_expires_at > now())
            FOR SHARE
          `;
          if (!approvedAsset.length) throw new Error('An attached image is pending rights review or no longer has valid rights approval. Review the exact saved image before publishing.');
          if ((attachment.placement === 'hero' || attachment.placement === 'inline') &&
              !String(approvedAsset[0].alt_text || '').trim()) {
            throw new Error('Hero and inline images require descriptive alt text before publication.');
          }
          if (attachment.placement === 'team_1' && !String(snapshot.team_1_name || '').trim()) {
            throw new Error('A team 1 logo requires the corresponding team name.');
          }
          if (attachment.placement === 'team_2' && !String(snapshot.team_2_name || '').trim()) {
            throw new Error('A team 2 logo requires the corresponding team name.');
          }
        }
      }
      // Direct human release records the same review and policy audit in this transaction.
      // No intermediate public state, no extra administrator, and no relaxation of media rights.
      if (directHumanRelease) {
        if (revision.workflow_status === 'draft') {
          await tx`UPDATE public.editorial_article_revisions SET workflow_status='in_review', submitted_by=${actorId}::uuid, submitted_at=now() WHERE id=${revision.id}::uuid`;
          await tx`INSERT INTO public.media_editorial_audit_events (actor_user_id,action,article_id,revision_id) VALUES (${actorId}::uuid,'submitted_for_review',${articleId}::uuid,${revision.id}::uuid)`;
        }
        await tx`UPDATE public.editorial_article_revisions SET workflow_status='approved', reviewed_by=${actorId}::uuid, reviewed_at=now() WHERE id=${revision.id}::uuid`;
        await tx`INSERT INTO public.media_editorial_audit_events (actor_user_id,action,article_id,revision_id,details) VALUES (${actorId}::uuid,'review_approved',${articleId}::uuid,${revision.id}::uuid,jsonb_build_object('directHumanRelease',true,'humanReviewConfirmed',true))`;
      }
      await tx`
        UPDATE public.editorial_articles SET
          title=${snapshot.title}, slug=${snapshot.slug}, excerpt=${snapshot.excerpt},
          body_markdown=${snapshot.body_markdown}, category=${snapshot.category},
          team_1_name=${snapshot.team_1_name}, team_2_name=${snapshot.team_2_name}, tags=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(snapshot.tags || [])}::text::jsonb)),
          seo_title=${snapshot.seo_title}, seo_description=${snapshot.seo_description},
          canonical_url=${snapshot.canonical_url}, author_display_name=${snapshot.author_display_name},
          is_headline=CASE WHEN origin='imported' THEN false ELSE ${Boolean(snapshot.is_headline)} END, is_breaking=CASE WHEN origin='imported' THEN false ELSE ${Boolean(snapshot.is_breaking)} END,
          status='published', review_status='approved', reviewed_by=${reviewerId}::uuid,
          reviewed_at=now(), published_at=CASE WHEN origin='imported' THEN original_created_at ELSE COALESCE(published_at, now()) END,
          updated_by=${actorId}::uuid, updated_at=now()
        WHERE id=${articleId}::uuid
      `;
      for (const attachment of revisionMedia) {
        const mediaId = attachment.media_id as string | null;
        if (attachment.placement === 'hero') {
          await tx`DELETE FROM public.editorial_article_media WHERE article_id=${articleId}::uuid AND placement='hero'`;
          if (mediaId && !attachment.remove_media) {
            await tx`INSERT INTO public.editorial_article_media (article_id, media_id, placement, position)
              VALUES (${articleId}::uuid, ${mediaId}::uuid, 'hero', 0)`;
          }
        } else if (attachment.placement === 'team_1' || attachment.placement === 'team_2') {
          await tx`DELETE FROM public.editorial_article_team_media
            WHERE article_id=${articleId}::uuid AND team_side=${attachment.placement}`;
          if (mediaId && !attachment.remove_media) {
            await tx`INSERT INTO public.editorial_article_team_media (article_id, team_side, media_id)
              VALUES (${articleId}::uuid, ${attachment.placement}, ${mediaId}::uuid)`;
          }
        } else if (attachment.placement === 'inline') {
          await tx`DELETE FROM public.editorial_article_media
            WHERE article_id=${articleId}::uuid AND placement='inline' AND position=${attachment.position}`;
          if (mediaId && !attachment.remove_media) {
            await tx`INSERT INTO public.editorial_article_media (article_id, media_id, placement, position)
              VALUES (${articleId}::uuid, ${mediaId}::uuid, 'inline', ${attachment.position})`;
          }
        }
        if (mediaId && !attachment.remove_media) {
          await tx`UPDATE public.media_assets SET is_public=true, updated_at=now() WHERE id=${mediaId}::uuid`;
        }
      }
      for (const videoAttachment of revisionVideos) {
        const videoId = videoAttachment.video_id as string | null;
        await tx`
          DELETE FROM public.editorial_article_videos
          WHERE article_id=${articleId}::uuid AND position=${videoAttachment.position}
        `;
        if (videoId && !videoAttachment.remove_video) {
          await tx`
            INSERT INTO public.editorial_article_videos (article_id, position, video_id)
            VALUES (${articleId}::uuid, ${videoAttachment.position}, ${videoId}::uuid)
          `;
          await tx`
            UPDATE public.media_video_assets
            SET is_public=true, updated_at=now()
            WHERE id=${videoId}::uuid
          `;
        }
      }
      if (existingVideoIds.length) {
        const oldIds = existingVideoIds.map((row: any) => row.video_id as string);
        await tx`
          UPDATE public.media_video_assets v
          SET is_public=false, updated_at=now()
          WHERE v.id = ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(oldIds)}::text::jsonb) AS entries(value)))
            AND NOT EXISTS (
              SELECT 1 FROM public.editorial_article_videos live
              WHERE live.video_id=v.id
            )
        `;
      }
      await tx`
        UPDATE public.editorial_article_revisions SET
          workflow_status='published', published_at=now(),
          public_media_policy_confirmed_by=${actorId}::uuid,
          public_media_policy_confirmed_at=now(),
          public_media_policy_version=${PUBLIC_MEDIA_POLICY_VERSION}
        WHERE id=${revision.id}::uuid
      `;
      // Automatic distribution is a separate, explicitly enabled route preference.
      // Never backfill old articles or trigger on subsequent editorial edits.
      if (articles[0].origin === 'automated' && articles[0].status !== 'published' && !directHumanRelease && isFactsportSocialDispatchReady() && (env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY!=='true') {
        // The application can stage before migration 0070 is applied. In that
        // case ordinary editorial publication is unaffected and no auto job is created.
        const [schema] = await tx`SELECT to_regclass('public.media_social_article_routes') IS NOT NULL AS ready`;
        if (schema?.ready === true) {
          const runs = await tx`SELECT task,subject_key,status FROM public.media_ai_generation_runs WHERE article_id=${articleId}::uuid LIMIT 2`;
          const routes = await tx`SELECT kind,channel_id::text,is_enabled,include_cover FROM public.media_social_article_routes WHERE is_enabled=true`;
          if (routes.length) {
            const channels = await tx`SELECT id::text,provider,channel_key,settings,is_enabled,supports_media,surface_scope FROM public.media_social_channels`;
            const [release] = await tx`SELECT revision_id::text FROM public.public_social_article_release WHERE article_id=${articleId}::uuid AND revision_id=${revision.id}::uuid`;
            const [cover] = await tx`
              SELECT m.id::text,m.content_type,m.byte_size
              FROM public.editorial_article_media am JOIN public.media_assets m ON m.id=am.media_id
              WHERE am.article_id=${articleId}::uuid AND am.placement='hero' AND am.position=0
                AND m.media_kind='image' AND m.is_public=true
                AND m.rights_status IN ('owned','licensed','editorial_exception')
                AND m.rights_reviewed_by IS NOT NULL AND m.rights_reviewed_at IS NOT NULL
                AND (m.usage_expires_at IS NULL OR m.usage_expires_at>now())
              LIMIT 1 FOR SHARE OF m
            `;
            const plan = planDailyArticleShares({
              origin: articles[0].origin, runs,
              release: { eligible: Boolean(release), articleId, revisionId: String(revision.id), title: snapshot.title, slug: snapshot.slug },
              channels: channels.map(channel => ({...channel,
                ready: isFactsportSocialChannelReady(channel.provider as FactsportSocialProvider, String(channel.channel_key)),
                mediaReady: isFactsportSocialMediaProviderReady(channel.provider as FactsportSocialProvider)})),
              routes, cover: cover ? {id: String(cover.id), contentType: String(cover.content_type), byteSize: Number(cover.byte_size), eligible: true} : null,
              nowMs: Date.now()
            });
            for (const job of plan) {
              if (!inspectPublicMediaArticle({title:job.contentText,canonical_url:job.linkUrl}).eligible) continue;
              const existing = await tx`SELECT id FROM public.media_social_publications
                WHERE article_id=${articleId}::uuid AND channel_id=${job.channelId}::uuid AND status IN ('scheduled','queued','publishing','published','failed') LIMIT 1`;
              if (existing.length) continue;
              const [publication] = await tx`
                INSERT INTO public.media_social_publications
                  (article_id,article_revision_id,auto_article_kind,channel_id,content_text,media_asset_ids,link_url,status,scheduled_at,idempotency_key,created_by,updated_by,distribution_scope,public_content_confirmed_by,public_content_confirmed_at)
                VALUES (${articleId}::uuid,${revision.id}::uuid,${job.kind},${job.channelId}::uuid,${job.contentText},
                  ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(job.mediaAssetIds)}::text::jsonb) AS entries(value)),
                  ${job.linkUrl},'scheduled',now(),${job.idempotencyKey},${actorId}::uuid,${actorId}::uuid,'public_media',${actorId}::uuid,now())
                ON CONFLICT (idempotency_key) DO NOTHING RETURNING id
              `;
              if (!publication) continue;
              await tx`INSERT INTO public.media_social_outbox(publication_id,status,available_at) VALUES (${publication.id}::uuid,'pending',now())`;
              await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
                VALUES (${actorId}::uuid,'social_scheduled',${articleId}::uuid,${revision.id}::uuid,
                  ${JSON.stringify({publicationId:publication.id,channelId:job.channelId,automatic:true,kind:job.kind,matchday:job.day,publicContentConfirmed:true})}::text::jsonb)`;
            }
          }
        }
      }
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id, details)
        VALUES (${actorId}::uuid, 'published', ${articleId}::uuid, ${revision.id}::uuid,
          ${JSON.stringify({ publicMediaPolicyVersion: PUBLIC_MEDIA_POLICY_VERSION, publicContentConfirmed: true, directHumanRelease })}::text::jsonb)
      `;
      return [String(articles[0].slug),String(snapshot.slug)];
    }));
    revalidateEditorial(slugs); return { success: true };
  } catch (error) {
    console.error('Editorial publish failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to publish article.') };
  }
}


export async function restoreEditorialRevision(articleId: string, revisionId: string): Promise<ActionResult<{ id: string }>> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId) || !/^[0-9a-f-]{36}$/i.test(revisionId)) {
    return { success: false, error: 'Invalid article or revision identifier.' };
  }
  try {
    const newRevisionId = await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;
      const articles = await tx`
        SELECT id, status FROM public.editorial_articles
        WHERE id=${articleId}::uuid FOR UPDATE
      `;
      if (!articles.length || articles[0].status === 'archived') throw new Error('Article is unavailable.');
      const source = await tx`
        SELECT id, revision_number, snapshot::text AS snapshot_text
        FROM public.editorial_article_revisions
        WHERE id=${revisionId}::uuid AND article_id=${articleId}::uuid
        LIMIT 1 FOR SHARE
      `;
      if (!source.length) throw new Error('The selected revision does not belong to this article.');
      const snapshot = JSON.parse(source[0].snapshot_text);
      const next = await tx`
        SELECT COALESCE(MAX(revision_number), 0)::integer AS current
        FROM public.editorial_article_revisions
        WHERE article_id=${articleId}::uuid
      `;
      if (articles[0].status !== 'published') {
        await tx`
          UPDATE public.editorial_articles SET
            title=${snapshot.title}, slug=${snapshot.slug}, excerpt=${snapshot.excerpt || null},
            body_markdown=${snapshot.body_markdown || ''}, category=${snapshot.category || 'Football'},
            team_1_name=${snapshot.team_1_name || null}, team_2_name=${snapshot.team_2_name || null},
            tags=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(Array.isArray(snapshot.tags) ? snapshot.tags : [])}::text::jsonb)),
            seo_title=${snapshot.seo_title || null}, seo_description=${snapshot.seo_description || null},
            canonical_url=${snapshot.canonical_url || null}, author_display_name=${snapshot.author_display_name || 'FactSport Desk'},
            is_headline=${Boolean(snapshot.is_headline)}, is_breaking=${Boolean(snapshot.is_breaking)},
            status='draft', review_status='pending', reviewed_by=NULL, reviewed_at=NULL,
            published_at=NULL, updated_by=${actorId}::uuid, updated_at=now()
          WHERE id=${articleId}::uuid
        `;
      }
      const created = await tx`
        INSERT INTO public.editorial_article_revisions
          (article_id, revision_number, snapshot, changed_by, change_note, workflow_status)
        VALUES (
          ${articleId}::uuid, ${Number(next[0].current) + 1},
          ${JSON.stringify(snapshot)}::text::jsonb, ${actorId}::uuid,
          ${'Restored from revision #' + source[0].revision_number}, 'draft'
        ) RETURNING id
      `;
      await tx`
        INSERT INTO public.editorial_article_revision_media
          (revision_id, placement, position, media_id, remove_media, updated_at)
        SELECT ${created[0].id}::uuid, placement, position, media_id, remove_media, now()
        FROM public.editorial_article_revision_media
        WHERE revision_id=${revisionId}::uuid
        ON CONFLICT (revision_id, placement, position) DO NOTHING
      `;
      await tx`
        INSERT INTO public.editorial_article_revision_videos
          (revision_id, position, video_id, remove_video, updated_at)
        SELECT ${created[0].id}::uuid, position, video_id, remove_video, now()
        FROM public.editorial_article_revision_videos
        WHERE revision_id=${revisionId}::uuid
        ON CONFLICT (revision_id, position) DO NOTHING
      `;
      await tx`
        INSERT INTO public.editorial_article_sources
          (article_id, revision_id, source_title, publisher, canonical_url, attribution_text, rights_reference, accessed_at)
        SELECT article_id, ${created[0].id}::uuid, source_title, publisher,
               canonical_url, attribution_text, rights_reference, accessed_at
        FROM public.editorial_article_sources
        WHERE revision_id=${revisionId}::uuid
      `;
      await tx`
        UPDATE public.editorial_article_revisions
        SET workflow_status='superseded'
        WHERE article_id=${articleId}::uuid
          AND id <> ${created[0].id}::uuid
          AND workflow_status IN ('draft','in_review','approved')
      `;
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id, revision_id, details)
        VALUES (
          ${actorId}::uuid, 'draft_saved', ${articleId}::uuid, ${created[0].id}::uuid,
          ${JSON.stringify({ restoredFromRevisionId: revisionId, restoredFromRevisionNumber: source[0].revision_number })}::text::jsonb
        )
      `;
      return created[0].id as string;
    }));
    revalidateEditorial();
    return { success: true, data: { id: newRevisionId } };
  } catch (error) {
    console.error('Editorial revision restore failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to restore revision.') };
  }
}

export async function archiveEditorialArticle(articleId: string): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('archive');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId)) return { success: false, error: 'Invalid article identifier.' };
  try {
    const slug=await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const actorId = authorization.user.domainUserId;
      const changed = await tx`
        UPDATE public.editorial_articles SET status='archived', updated_by=${actorId}::uuid, updated_at=now()
        WHERE id=${articleId}::uuid AND status <> 'archived' RETURNING id, slug
      `;
      if (!changed.length) throw new Error('Article was not found or is already archived.');
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, article_id)
        VALUES (${actorId}::uuid, 'archived', ${articleId}::uuid)
      `;
      return String(changed[0].slug);
    }));
    revalidateEditorial([slug]); return { success: true };
  } catch (error) {
    return { success: false, error: safeEditorialError(error, 'Unable to archive article.') };
  }
}


export async function addEditorialSource(input: {
  articleId: string; sourceTitle: string; publisher?: string;
  canonicalUrl: string; attributionText?: string; rightsReference?: string;
}): Promise<ActionResult<{ id: string }>> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  try {
    if (!/^[0-9a-f-]{36}$/i.test(input?.articleId || '')) {
      return { success: false, error: 'Invalid article reference.' };
    }
    const sourceTitle = cleanText(input.sourceTitle, 240);
    const publisher = cleanText(input.publisher, 160) || null;
    const canonicalUrl = safeHttpUrl(cleanText(input.canonicalUrl, 2048));
    const attributionText = cleanText(input.attributionText, 500) || null;
    const rightsReference = cleanText(input.rightsReference, 2048) || null;
    if (sourceTitle.length < 3 || !canonicalUrl) {
      return { success: false, error: 'Provide a source title and a valid HTTP or HTTPS source URL.' };
    }
    const result = await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const articles = await tx`
        SELECT id, slug, status FROM public.editorial_articles
        WHERE id=${input.articleId}::uuid AND status <> 'archived'
        FOR UPDATE
      `;
      if (!articles.length) throw new Error('Article was not found or has been archived.');
      const draftRevision = await tx`
        SELECT id FROM public.editorial_article_revisions
        WHERE article_id=${input.articleId}::uuid AND workflow_status='draft'
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      if (!draftRevision.length) throw new Error('Save a draft revision before adding source provenance.');
      const inserted = await tx`
        INSERT INTO public.editorial_article_sources
          (article_id, revision_id, source_title, publisher, canonical_url, attribution_text, rights_reference)
        VALUES (
          ${input.articleId}::uuid, ${draftRevision[0].id}::uuid, ${sourceTitle}, ${publisher},
          ${canonicalUrl}, ${attributionText}, ${rightsReference}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO public.media_editorial_audit_events
          (actor_user_id, action, article_id, revision_id, details)
        VALUES (
          ${authorization.user.domainUserId}::uuid, 'source_added', ${input.articleId}::uuid, ${draftRevision[0].id}::uuid,
          ${JSON.stringify({ sourceTitle, publisher, canonicalUrl })}::text::jsonb
        )
      `;
      return { id: inserted[0].id as string, slug: articles[0].slug as string, status: articles[0].status as string };
    }));
    revalidatePath('/admin/news');
    if (result.status === 'published') revalidatePath('/news/' + result.slug);
    return { success: true, data: { id: result.id } };
  } catch (error) {
    console.error('Editorial source creation failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to add the editorial source.') };
  }
}

/**
 * Generate an editorial suggestion from a saved draft and its recorded source
 * metadata. The result is returned to the editor only; this action never saves,
 * submits, approves or publishes AI output.
 */
export async function generateEditorialAiSuggestion(articleId: string): Promise<ActionResult<{
  content: string; providerId: string; modelRef: string; sourceIds: string[];
}>> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(articleId || '')) return { success: false, error: 'Invalid article reference.' };

  try {
    const source = await withFactsportEditorialPostgres(async sql => {
      const rows = await sql`
        SELECT r.id AS revision_id, r.snapshot,
          COALESCE(jsonb_agg(jsonb_build_object(
            'id', s.id,
            'title', s.source_title,
            'publisher', s.publisher,
            'url', s.canonical_url,
            'attribution', s.attribution_text
          ) ORDER BY s.created_at DESC) FILTER (WHERE s.id IS NOT NULL), '[]'::jsonb) AS sources
        FROM public.editorial_articles a
        JOIN LATERAL (
          SELECT id, snapshot FROM public.editorial_article_revisions
          WHERE article_id=a.id AND workflow_status='draft'
          ORDER BY revision_number DESC LIMIT 1
        ) r ON true
        LEFT JOIN public.editorial_article_sources s
          ON s.article_id=a.id AND s.revision_id=r.id
        WHERE a.id=${articleId}::uuid AND a.status <> 'archived'
        GROUP BY r.id, r.snapshot
      `;
      return rows[0] as { revision_id: string; snapshot: Record<string, unknown>; sources: Array<{
        id: string; title: string; publisher: string | null; url: string; attribution: string | null;
      }> } | undefined;
    });
    if (!source) return { success: false, error: 'Save an article draft before requesting an AI suggestion.' };
    // A saved human reporting revision is a real internal grounding record.
    // External citations are optional and are never fabricated.
    const sourceIds = [source.revision_id, ...source.sources.map(item => item.id)];

    const snapshot = source.snapshot;
    const bodyMarkdown = typeof snapshot.body_markdown === 'string' ? snapshot.body_markdown.trim() : '';
    if (bodyMarkdown.length < 80) return { success: false, error: 'Add the verified reporting facts to the saved draft before generating a suggestion.' };

    const selected = await createConfiguredAiProvider();
    const result = await selected.provider.generateDraft({
      task: 'editorial-preview',
      promptVersion: 'factsport-newsroom-draft-v2',
      sourceIds,
      input: {
        jobRunKey: `newsroom:${source.revision_id}:${crypto.randomUUID()}`,
        title: snapshot.title,
        excerpt: snapshot.excerpt,
        category: snapshot.category,
        team_1_name: snapshot.team_1_name,
        team_2_name: snapshot.team_2_name,
        tags: snapshot.tags,
        verifiedReportingDraft: bodyMarkdown,
        internalReportingRevisionId: source.revision_id,
        attributionInstruction: 'Use only supplied facts. Do not invent citations or sources. Original internal reporting and statistics need no fabricated external attribution. Retain necessary credits and quotations for provided external material.',
        recordedSources: source.sources.map(({ id, title, publisher, url, attribution }) => ({
          id, title, publisher, url, attribution,
        })),
      },
    });
    if (result.content.length > 100_000) return { success: false, error: 'The AI response exceeded the draft size limit.' };
    return { success: true, data: {
      content: result.content,
      providerId: selected.id,
      modelRef: result.modelRef,
      sourceIds: result.sourceIds,
    } };
  } catch (error) {
    console.error('Editorial AI suggestion failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to generate an editorial suggestion.') };
  }
}


/**
 * Atomically attach an authorized external video to the active draft and record
 * its source. Reject stale editors instead of overwriting newer draft changes.
 */
export async function attachExternalVideoToDraft(input: {
  articleId: string; expectedRevisionId: string; expectedSnapshotEtag: string; expectedBody: string; videoUrl: string;
  title: string; attributionText: string; rightsReference: string;
}): Promise<ActionResult> {
  const authorization = await authorizeMediaEditorialAction('draft');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!/^[0-9a-f-]{36}$/i.test(input?.articleId || '')) {
    return { success: false, error: 'Invalid article identifier.' };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input?.expectedRevisionId || '')) {
    return { success: false, error: 'A valid draft revision identity is required.' };
  }
  if (!/^[a-f0-9]{32}$/i.test(input?.expectedSnapshotEtag || '')) {
    return { success: false, error: 'A valid saved draft version is required.' };
  }
  const title = cleanText(input.title, 180).replace(/[<>"'&]/g, '');
  const attributionText = cleanText(input.attributionText, 500);
  const rightsReference = cleanText(input.rightsReference, 2048);
  if (title.length < 3 || !attributionText || !rightsReference) {
    return { success: false, error: 'Video title, public attribution and private rights reference are required.' };
  }
  let canonicalUrl: string;
  let embedUrl: string;
  let publisher: string;
  try {
    const url = new URL(input.videoUrl.trim());
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    const host = url.hostname.toLowerCase();
    let videoId = '';
    if (host === 'youtu.be') videoId = url.pathname.split('/')[1] || '';
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
      if (url.pathname === '/watch') videoId = url.searchParams.get('v') || '';
      else if (/^\/(embed|shorts|live)\//.test(url.pathname)) videoId = url.pathname.split('/')[2] || '';
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      canonicalUrl = 'https://www.youtube.com/watch?v=' + videoId;
      embedUrl = 'https://www.youtube-nocookie.com/embed/' + videoId;
      publisher = 'YouTube';
    } else if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
      const match = url.pathname.match(/^\/(?:video\/)?([0-9]+)\/?$/);
      if (!match) throw new Error();
      canonicalUrl = 'https://vimeo.com/' + match[1];
      embedUrl = 'https://player.vimeo.com/video/' + match[1];
      publisher = 'Vimeo';
    } else throw new Error();
  } catch {
    return { success: false, error: 'Only approved HTTPS YouTube or Vimeo video URLs are supported.' };
  }

  try {
    await withFactsportEditorialPostgres(async sql => sql.begin(async tx => {
      const articles = await tx`
        SELECT id, status FROM public.editorial_articles
        WHERE id=${input.articleId}::uuid AND status <> 'archived' FOR UPDATE
      `;
      if (!articles.length) throw new Error('Article was not found or is archived.');
      const revisions = await tx`
        SELECT id, snapshot::text AS snapshot_text, md5(snapshot::text) AS snapshot_etag
        FROM public.editorial_article_revisions
        WHERE article_id=${input.articleId}::uuid AND workflow_status='draft'
        ORDER BY revision_number DESC LIMIT 1 FOR UPDATE
      `;
      if (!revisions.length) throw new Error('Save a draft revision before attaching a video.');
      if (String(revisions[0].id) !== input.expectedRevisionId) {
        throw new Error('A newer draft revision exists. Reload the newsroom before attaching video.');
      }
      if (revisions[0].snapshot_etag !== input.expectedSnapshotEtag) {
        throw new Error('This draft was changed in another editor. Reload before attaching video.');
      }
      const snapshot = JSON.parse(revisions[0].snapshot_text);
      const currentBody = String(snapshot.body_markdown || '');
      if (typeof input.expectedBody !== 'string' || input.expectedBody !== currentBody) {
        throw new Error('This draft has changed. Save or reload the latest draft before inserting video.');
      }
      const embed = '<iframe src="' + embedUrl + '" title="' + title +
        '" loading="lazy" referrerpolicy="no-referrer" allowfullscreen></iframe>';
      const updatedBody = currentBody.trimEnd() + '\n\n' + embed + '\n\n' + attributionText;
      if (updatedBody.length > 100000) throw new Error('Article body is too large.');
      const updatedSnapshot = { ...snapshot, body_markdown: updatedBody };

      await tx`
        INSERT INTO public.editorial_article_sources
          (article_id, revision_id, source_title, publisher, canonical_url, attribution_text, rights_reference)
        VALUES (${input.articleId}::uuid, ${revisions[0].id}::uuid,
          ${title}, ${publisher}, ${canonicalUrl}, ${attributionText}, ${rightsReference})
      `;
      await tx`
        UPDATE public.editorial_article_revisions SET snapshot=${JSON.stringify(updatedSnapshot)}::text::jsonb
        WHERE id=${revisions[0].id}::uuid AND workflow_status='draft'
      `;
      if (articles[0].status !== 'published') {
        await tx`
          UPDATE public.editorial_articles
          SET body_markdown=${updatedBody}, updated_by=${authorization.user.domainUserId}::uuid, updated_at=now()
          WHERE id=${input.articleId}::uuid AND status <> 'archived'
        `;
      }
      await tx`
        INSERT INTO public.media_editorial_audit_events
          (actor_user_id, action, article_id, revision_id, details)
        VALUES (${authorization.user.domainUserId}::uuid, 'source_added',
          ${input.articleId}::uuid, ${revisions[0].id}::uuid,
          ${JSON.stringify({ canonicalUrl, publisher, title, mediaKind: 'external_video' })}::text::jsonb)
      `;
    }));
    revalidateEditorial();
    return { success: true };
  } catch (error) {
    console.error('External video draft attachment failed (sanitized)');
    return { success: false, error: safeEditorialError(error, 'Unable to attach external video.') };
  }
}
