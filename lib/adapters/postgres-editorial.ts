/**
 * Public editorial read adapter for Factsport V2.
 * Queries only published, rights-filtered PostgreSQL views; no browser DB access.
 * Each operation creates and closes its own request-scoped Hyperdrive client.
 */
import 'server-only';
import { withFactsportPostgres } from '@/lib/adapters/postgres-client';
import { isFactsportMediaVideoSchemaReady } from '@/lib/media/readiness';

export interface PublicEditorialArticle {
  id: string; slug: string; title: string; excerpt: string | null;
  body_markdown: string; category: string; tags: string[];
  is_headline: boolean; is_breaking: boolean; author_display_name: string;
  published_at: string; created_at: string; updated_at: string;
  canonical_url: string | null; hero_media_key: string | null;
  hero_media_content_type: string | null; hero_media_alt_text: string | null;
  hero_media_attribution: string | null;
  origin: 'manual' | 'ai_assisted' | 'automated' | 'imported' | 'unknown';
  seo_title: string | null;
  seo_description: string | null;
  original_created_at: string | null;
  last_verified_at: string | null;
  team_1_name: string | null; team_2_name: string | null;
  team_1_logo_key: string | null; team_2_logo_key: string | null;
  inline_media?: Array<{ position: number; object_key: string; content_type: string; width: number | null; height: number | null; alt_text: string | null; attribution_text: string | null }>;
  sources?: Array<{ id: string; source_title: string; publisher: string | null; canonical_url: string; attribution_text: string | null; accessed_at: string }>;
  videos?: Array<{ video_id: string; title: string; description: string | null; duration_seconds: number | null; width: number | null; height: number | null; attribution_text: string | null; position: number }>;
}
export interface PublicMediaAsset {
  object_key: string; content_type: string; byte_size: number;
  sha256: string | null; width: number | null; height: number | null;
  alt_text: string | null; attribution_text: string | null;
}

export async function listPublicEditorialArticles(input: {
  category?: string | null; limit?: number; offset?: number;
} = {}) {
  const limit = input.limit ?? 25;
  const offset = input.offset ?? 0;
  const category = input.category?.trim() || null;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial offset');
  if (category && category.length > 80) throw new Error('Invalid editorial category');
  return withFactsportPostgres(async sql => {
    if (category && category !== 'All') {
      return sql`
        SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
               is_headline, is_breaking, author_display_name, published_at,
               created_at, updated_at, canonical_url, hero_media_key,
               hero_media_content_type, hero_media_alt_text, hero_media_attribution,
               origin, seo_title, seo_description, original_created_at, last_verified_at,
               team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
               (SELECT count(*)::integer FROM public.public_editorial_articles WHERE category = ${category} AND NOT (origin = 'automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})?
        FROM public.public_editorial_articles
        WHERE category = ${category} AND NOT (origin = 'automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})? published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles WHERE NOT (origin = 'automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})?
      FROM public.public_editorial_articles
      WHERE NOT (origin = 'automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})? DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE NOT (origin = 'automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})?
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
      AND (title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern})
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}
)) AS total_count
        FROM public.public_editorial_articles
        WHERE category = ${category}
        ORDER BY published_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key,
             (SELECT count(*)::integer FROM public.public_editorial_articles) AS total_count
      FROM public.public_editorial_articles
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  });
}

export async function searchPublicEditorialArticles(input: {
  query: string; limit?: number; offset?: number;
}) {
  const rawQuery = typeof input.query === 'string' ? input.query.trim() : '';
  const query = rawQuery.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 100).trim();
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (!query) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid editorial search page size');
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid editorial search offset');
  const pattern = `%${query}%`;
  return withFactsportPostgres(async sql => sql`
    SELECT id, slug, title, excerpt, category, to_jsonb(tags) AS tags, published_at,
           hero_media_key, hero_media_content_type, hero_media_alt_text,
           count(*) OVER()::integer AS total_count
    FROM public.public_editorial_articles
    WHERE title ILIKE ${pattern}
       OR coalesce(excerpt, '') ILIKE ${pattern}
       OR coalesce(category, '') ILIKE ${pattern}
       OR coalesce(tags::text, '') ILIKE ${pattern}
    ORDER BY CASE WHEN title ILIKE ${pattern} THEN 0 ELSE 1 END,
             published_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function getPublicEditorialArticle(slug: string): Promise<PublicEditorialArticle | null> {
  if (!slug || slug.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id, slug, title, excerpt, body_markdown, category, to_jsonb(tags) AS tags,
             is_headline, is_breaking, author_display_name, published_at,
             created_at, updated_at, canonical_url, hero_media_key,
             hero_media_content_type, hero_media_alt_text, hero_media_attribution,
             origin, seo_title, seo_description, original_created_at, last_verified_at,
             team_1_name, team_2_name, team_1_logo_key, team_2_logo_key
      FROM public.public_editorial_articles
      WHERE slug = ${slug}
      LIMIT 1
    `;
    const article = rows[0] as PublicEditorialArticle | undefined;
    if (!article) return null;
    const inlineMedia = await sql`
      SELECT position, object_key, content_type, width, height, alt_text, attribution_text
      FROM public.public_editorial_article_inline_media
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, object_key ASC
    `;
    const sources = await sql`
      SELECT id, source_title, publisher, canonical_url, attribution_text, accessed_at
      FROM public.public_editorial_article_sources
      WHERE article_id = ${article.id}::uuid
      ORDER BY accessed_at DESC, source_title ASC
    `;
    const videos = isFactsportMediaVideoSchemaReady() ? await sql`
      SELECT video_id, title, description, duration_seconds, width, height, attribution_text, position
      FROM public.public_editorial_article_videos
      WHERE article_id = ${article.id}::uuid
      ORDER BY position ASC, video_id ASC
    ` : [];
    return {
      ...article,
      inline_media: inlineMedia as unknown as PublicEditorialArticle['inline_media'],
      sources: sources as unknown as PublicEditorialArticle['sources'],
      videos: videos as unknown as PublicEditorialArticle['videos'],
    };
  });
}

export async function getPublicMediaAsset(key: string) {
  if (!key || key.length > 512 || !/^editorial\/[A-Za-z0-9/_-]+$/.test(key) || key.includes('..') || key.includes('//')) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT object_key, content_type, byte_size, sha256, width, height, alt_text, attribution_text
      FROM public.public_media_assets
      WHERE object_key = ${key}
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}

/** Approved match journalism, tied to canonical match UUID and published source.
 * Only public views are queried; no access to private automation ledger.
 * Exact source URL also disambiguates historic shortened slugs.
 */
export async function listPublicMatchEditorial(matchId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) return [];
  const key=matchId.toLowerCase().replaceAll('-','');
  const slugs=['ai-match-preview-'+key,'ai-match-analysis-'+key,'ai-match-preview-'+key.slice(0,20),'ai-match-analysis-'+key.slice(0,20)];
  return withFactsportPostgres(async sql=>sql`
    SELECT a.id, a.slug, a.title, a.body_markdown, a.published_at, a.author_display_name
    FROM public.public_editorial_articles a
    WHERE a.origin='automated' AND a.slug = ANY(${slugs}::text[])
      AND EXISTS (
        SELECT 1 FROM public.public_editorial_article_sources s
        WHERE s.article_id=a.id AND s.canonical_url=${'https://factsport.com/match/'+matchId.toLowerCase()}
      )
    ORDER BY CASE WHEN a.slug LIKE 'ai-match-analysis-%' THEN 0 ELSE 1 END,
      a.published_at DESC, a.id DESC
    LIMIT 4
  `);
}
