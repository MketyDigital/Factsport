import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { listPublicEditorialArticles } from '@/lib/adapters/postgres-editorial';
import { toPlainText } from '@/lib/seo/json-ld';
import { isCanonicalMediaHost } from '@/lib/seo/host';

export const runtime = 'edge';
export const revalidate = 60;

const BASE_URL = 'https://factsport.com';

function escapeXml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]!);
}

function unavailable() {
  return new NextResponse('RSS feed temporarily unavailable', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
  });
}

export async function GET(request: Request) {
  const environment = env.FACTSPORT_ENVIRONMENT ?? process.env.FACTSPORT_ENVIRONMENT;
  const requestHost = new URL(request.url).hostname;
  if (environment !== 'development' && environment !== 'staging' && !isCanonicalMediaHost(requestHost)) {
    return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  let articles: any[] = [];
  if (process.env.FACTSPORT_EDITORIAL_BACKEND === 'postgres') {
    try {
      articles = await listPublicEditorialArticles({ limit: 20, offset: 0 });
    } catch {
      return unavailable();
    }
  } else {
    if (process.env.NODE_ENV !== 'development') return unavailable();
    try {
      const { createClient } = await import('@supabase/supabase-js');
      const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { data, error } = await supabase
        .from('news')
        .select('slug, title, body, created_at')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) return unavailable();
      articles = data || [];
    } catch {
      return unavailable();
    }
  }

  const items = articles.flatMap(article => {
    const slug = typeof article.slug === 'string' ? article.slug : '';
    const publishedAt = article.published_at || article.created_at;
    const timestamp = publishedAt ? new Date(publishedAt) : null;
    if (!slug || !timestamp || !Number.isFinite(timestamp.getTime())) return [];
    const url = `${BASE_URL}/news/${encodeURIComponent(slug)}`;
    const description = toPlainText(article.excerpt || article.body_markdown || article.body, 500);
    return [`
    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${timestamp.toUTCString()}</pubDate>
      <description>${escapeXml(description)}</description>
    </item>`];
  }).join('');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>FactSport — Breaking News</title>
    <link>${BASE_URL}</link>
    <description>The latest football news, transfers, and sports updates.</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}
  </channel>
</rss>`;

  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30',
    },
  });
}
