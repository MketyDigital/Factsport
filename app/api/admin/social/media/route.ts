import { NextResponse } from 'next/server';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';

export const runtime = 'edge';

export async function GET(request: Request) {
  const authorization = await authorizeMediaEditorialAction('social');
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, {
      status: authorization.status,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim().replace(/[%_\\]/g, '').slice(0, 100);
  const articleId=url.searchParams.get('articleId');
  if(articleId!==null&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(articleId))return NextResponse.json({error:'Invalid linked article.'},{status:400,headers:{'Cache-Control':'private, no-store'}});
  const rawOffset = Number(url.searchParams.get('offset') || '0');
  const offset = Number.isInteger(rawOffset) ? Math.max(0, Math.min(rawOffset, 5000)) : 0;
  try {
    const assets = await withFactsportEditorialPostgres(async sql => sql`
      SELECT m.id, m.object_key, m.content_type, m.width, m.height, m.alt_text, m.attribution_text
      FROM public.media_assets m
      WHERE m.media_kind='image' AND m.is_public=true
        AND m.rights_status IN ('owned','licensed','editorial_exception')
        AND m.rights_reviewed_by IS NOT NULL AND m.rights_reviewed_at IS NOT NULL
        AND (m.usage_expires_at IS NULL OR m.usage_expires_at > now())
            AND (EXISTS (
              SELECT 1 FROM public.editorial_article_media am
              JOIN public.editorial_articles a ON a.id=am.article_id
              WHERE am.media_id=m.id AND a.status='published' AND a.review_status='approved'
                AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL AND a.published_at <= now()
            ) OR EXISTS (
              SELECT 1 FROM public.editorial_article_team_media tm
              JOIN public.editorial_articles a ON a.id=tm.article_id
              WHERE tm.media_id=m.id AND a.status='published' AND a.review_status='approved'
                AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL AND a.published_at <= now()
            ))
        AND (${articleId}::uuid IS NULL OR EXISTS (
          SELECT 1 FROM public.editorial_article_media am JOIN public.editorial_articles a ON a.id=am.article_id
          WHERE am.media_id=m.id AND am.placement='hero' AND a.id=${articleId}::uuid
            AND a.status='published' AND a.review_status='approved' AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL AND a.published_at<=now()
        ))
        AND (
          ${query} = ''
          OR m.object_key ILIKE ${'%' + query + '%'}
          OR COALESCE(m.alt_text, '') ILIKE ${'%' + query + '%'}
          OR COALESCE(m.attribution_text, '') ILIKE ${'%' + query + '%'}
        )
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT 51 OFFSET ${offset}
    `);
    return NextResponse.json({
      success: true,
      assets: assets.slice(0, 50),
      page: { offset, limit: 50, hasMore: assets.length > 50, nextOffset: assets.length > 50 ? offset + 50 : null },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Public social media asset lookup failed', error);
    return NextResponse.json({ error: 'Public Media assets are not available.' }, {
      status: 503,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
}
