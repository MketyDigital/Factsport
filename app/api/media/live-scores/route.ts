import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { listPostgresLiveScoreSnapshot } from '@/lib/adapters/postgres-matches';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const unavailable = () => NextResponse.json(
  { error: 'Live score snapshot is not enabled.' },
  { status: 503, headers: { 'Cache-Control': 'no-store' } },
);
type WorkerCache = CacheStorage & { default?: Cache };

/**
 * Read-only snapshot of canonical rows maintained by the managed sports sync.
 * This route never polls providers or accepts client writes; fast live viewers
 * use the separate shared WebSocket match rooms.
 */
export async function GET(request: Request) {
  if ((env.FACTSPORT_MATCHES_BACKEND ?? process.env.FACTSPORT_MATCHES_BACKEND) !== 'postgres') {
    return unavailable();
  }
  const isStaging = env.FACTSPORT_ENVIRONMENT === 'staging';
  const cache = !isStaging
    ? (globalThis as typeof globalThis & { caches?: WorkerCache }).caches?.default
    : undefined;
  const cacheUrl = new URL(request.url);
  cacheUrl.pathname = '/api/cache/live-score-snapshot';
  cacheUrl.search = '';
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    } catch {
      // Cache faults fall through to the canonical database reader.
    }
  }

  try {
    const rows = await listPostgresLiveScoreSnapshot();
    const response = NextResponse.json(
      { matches: rows, refreshedAt: new Date().toISOString() },
      { headers: {
        'Cache-Control': isStaging
          ? 'private, no-store, max-age=0'
          : 'public, max-age=0, s-maxage=10, stale-while-revalidate=5',
      } },
    );
    if (cache) {
      try { await cache.put(cacheKey, response.clone()); } catch {
        // Snapshot delivery stays available if edge storage is unavailable.
      }
    }
    return response;
  } catch {
    return NextResponse.json(
      { error: 'Live scores temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
