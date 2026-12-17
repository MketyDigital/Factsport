import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { getPostgresMatchById } from '@/lib/adapters/postgres-matches';
import { normalizeLegacyEspnSummary } from '@/lib/live/legacy-espn-summary.mjs';
import { isFinishedMatchStatus, isLiveMatchStatus } from '@/lib/media/match-phase';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ESPN_ID = /^[a-zA-Z0-9_-]{1,32}$/;
const NO_STORE = { 'Cache-Control': 'no-store' };
type WorkerCache = CacheStorage & { default?: Cache };

function cacheSeconds(status: string) {
  if (isLiveMatchStatus(status)) return 3;
  if (isFinishedMatchStatus(status)) return 3600;
  return 60;
}

function lastStoredSnapshot(match: Record<string, any>, servedAt: string) {
  return {
    id: match.id,
    espn_id: match.espn_id,
    status: match.status,
    home_score: match.home_score,
    away_score: match.away_score,
    displayClock: match.display_clock || '',
    match_events: match.match_events || [],
    events: match.match_events || [],
    stats: match.stats || {},
    lineups: match.lineups || {},
    venue: match.venue || null,
    referees: match.referees || [],
    source: 'postgres_snapshot',
    observedAt: match.source_updated_at || null,
    source_updated_at: match.source_updated_at || null,
    final_result_provider: match.final_result_provider || null,
    final_result_verified_at: match.final_result_verified_at || null,
    servedAt,
    stale: true,
  };
}

function verifiedFinalSnapshot(match: Record<string, any>, servedAt: string) {
  return {
    ...lastStoredSnapshot(match, servedAt),
    source: 'football_data_verified_final',
    observedAt: match.final_result_verified_at || match.source_updated_at || null,
    stale: false,
  };
}

const failed = () => NextResponse.json(
  { error: 'Fast match data is not enabled.' }, { status: 503, headers: NO_STORE },
);

/**
 * Canonical-match-keyed public viewer path.
 *
 * The old uploaded fast Worker is preserved as an inert .js.txt source, not
 * imported. ESPN provider requests never access the former D1 MOTM tables.
 * DB background ingestion and social outbox remain separate workflows.
 */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if ((env.FACTSPORT_FAST_LIVE_BACKEND ?? process.env.FACTSPORT_FAST_LIVE_BACKEND) !== 'postgres' ||
      (env.FACTSPORT_MATCH_DETAIL_BACKEND ?? process.env.FACTSPORT_MATCH_DETAIL_BACKEND) !== 'postgres') {
    return failed();
  }
  if (!UUID.test(params.id)) {
    return NextResponse.json({ error: 'Invalid match identifier.' }, { status: 400, headers: NO_STORE });
  }

  const isStaging = env.FACTSPORT_ENVIRONMENT === 'staging';
  const query = new URL(request.url).searchParams;
  const recover = query.get('recovery') === '1';
  const storedOnly = query.get('stored') === '1' || recover;
  const publicHost = /^(www\.)?factsport\.com$/i.test(new URL(request.url).hostname);
  const cacheStore = (!isStaging || (storedOnly && publicHost))
    ? (globalThis as typeof globalThis & { caches?: WorkerCache }).caches?.default
    : undefined;
  const projectionUrl = new URL(request.url);
  projectionUrl.pathname = '/api/cache/match-projection/' + params.id;
  projectionUrl.search = '';
  const projectionKey = new Request(projectionUrl.toString(), { method: 'GET' });

  let match: Record<string, any> | null = null;
  let projectionCacheHit = false;
  if (cacheStore) {
    try {
      const cachedProjection = await cacheStore.match(projectionKey);
      if (cachedProjection) {
        match = await cachedProjection.json() as Record<string, any>;
        projectionCacheHit = true;
      }
    } catch {
      // A cache fault is not a database outage; continue to the canonical reader.
    }
  }
  if (!projectionCacheHit) {
    try {
      match = await getPostgresMatchById(params.id);
    } catch {
      return NextResponse.json({ error: 'Match reader unavailable.' }, { status: 503, headers: NO_STORE });
    }
    if (match && cacheStore) {
      try {
        const projection = {
          id: match.id, espn_id: match.espn_id, status: match.status,
          home_score: match.home_score, away_score: match.away_score,
          display_clock: match.display_clock, match_events: match.match_events,
          stats: match.stats, lineups: match.lineups, venue: match.venue,
          referees: match.referees, source: match.source,
          source_updated_at: match.source_updated_at,
          final_result_provider: match.final_result_provider,
          final_result_verified_at: match.final_result_verified_at,
        };
        const linkedToEspn = typeof match.espn_id === 'string' && ESPN_ID.test(match.espn_id);
        const ttl = linkedToEspn ? 3 : 60;
        await cacheStore.put(projectionKey, new Response(JSON.stringify(projection), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=0, s-maxage=${ttl}` },
        }));
      } catch {
        // A cache fault should not block a valid canonical database response.
      }
    }
  }
  if (!match) return NextResponse.json({ error: 'Match not found.' }, { status: 404, headers: NO_STORE });

  const servedAt = new Date().toISOString();
  const espnId = String(match.espn_id || '');
  if (match.final_result_provider === 'football-data' &&
      ['FT', 'FINISHED', 'AET', 'PEN', 'AWARDED'].includes(String(match.status || '').toUpperCase())) {
    return NextResponse.json(verifiedFinalSnapshot(match, servedAt), {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=3600' },
    });
  }
  // Recovery is database-only; never start a provider request per viewer.
  if (storedOnly) {
    if(recover&&isLiveMatchStatus(String(match.status||''))&&ESPN_ID.test(espnId)&&env.FACTSPORT_LIVE_MATCH_ROOMS){
      try{
        const room=env.FACTSPORT_LIVE_MATCH_ROOMS;
        const target=new URL('https://room.internal/snapshot');
        target.searchParams.set('matchId',String(match.id));
        target.searchParams.set('espnId',espnId);
        const result=await room.get(room.idFromName('match:'+match.id)).fetch(new Request(target));
        if(result.ok){
          const data=await result.json() as Record<string,any>;
          if(data.id===match.id&&data.espn_id===espnId&&data.source==='espn_fast'&&data.stale===false)
            return NextResponse.json(data,{headers:NO_STORE});
        }
      }catch{/* fall back to the last canonical detail, without direct provider fetch */}
    }
    return NextResponse.json(lastStoredSnapshot(match, servedAt), { headers: NO_STORE });
  }
  if (!ESPN_ID.test(espnId)) {
    return NextResponse.json(lastStoredSnapshot(match, servedAt), {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=30' },
    });
  }

  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/media/live/matches/' + match.id;
  cacheKeyUrl.search = '?espn=' + encodeURIComponent(espnId);
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
  const edgeCache = cacheStore;

  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) {
        const cached = await hit.json() as Record<string, any>;
        const ttl = cacheSeconds(String(cached.status || ''));
        const publicCached: Record<string, any> = { ...cached, servedAt,
          stale: !cached.observedAt || Date.now() - Date.parse(cached.observedAt) > ttl * 1000,
        };
        delete publicCached.predictor;
        return NextResponse.json(publicCached, { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${ttl}` } });
      }
    } catch {
      // A cache fault is not an ESPN outage; continue to the provider.
    }
  }

  try {
    const upstreamUrl = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=' + encodeURIComponent(espnId);
    const response = await fetch(upstreamUrl, {
      signal: AbortSignal.timeout(3500),
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok || Number(response.headers.get('content-length') || 0) > 1_250_000) {
      throw new Error('ESPN summary unavailable or too large');
    }
    const raw = await response.text();
    if (raw.length > 1_250_000) throw new Error('ESPN summary exceeded safe size');
    const normalized = normalizeLegacyEspnSummary(JSON.parse(raw), espnId);
    const observedAt = new Date().toISOString();
    const ttl = cacheSeconds(normalized.status);
    const payload: Record<string, any> = { ...normalized, id: match.id, espn_id: espnId, source: 'espn_fast',
      observedAt, stale: false };
    delete payload.predictor;
    if (edgeCache) {
      try {
        await edgeCache.put(cacheKey, new Response(JSON.stringify(payload), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=0, s-maxage=${ttl}` },
        }));
      } catch {
        // Cache/storage faults should not block a valid ESPN response.
      }
    }
    return NextResponse.json({ ...payload, servedAt }, {
      headers: { 'Cache-Control': isStaging ? 'private, no-store, max-age=0'
        : `public, max-age=0, s-maxage=${ttl}` },
    });
  } catch {
    // Do not invent fresh data when ESPN is unavailable or unmatched.
    return NextResponse.json(lastStoredSnapshot(match, servedAt), { headers: NO_STORE });
  }
}
