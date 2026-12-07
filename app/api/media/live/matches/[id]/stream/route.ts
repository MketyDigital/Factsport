import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { getPostgresMatchById } from '@/lib/adapters/postgres-matches';
import { isLiveScoreStatus, LIVE_SCORE_WS_PROTOCOL, parseLiveScoreRoomProtocol } from '@/lib/live/live-score-fanout.mjs';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ESPN_ID = /^[a-zA-Z0-9_-]{1,32}$/;
const NO_STORE = { 'Cache-Control': 'no-store' };
type WorkerCache = CacheStorage & { default?: Cache };
const matchChecks = new Map<string, Promise<Record<string, any> | null>>();

function unavailable(status = 503) {
  return NextResponse.json({ error: 'Live stream is temporarily unavailable.' }, { status, headers: NO_STORE });
}

async function getRoomMatch(request: Request, matchId: string) {
  const cache = (globalThis as typeof globalThis & { caches?: WorkerCache }).caches?.default;
  const cacheUrl = new URL(request.url);
  cacheUrl.pathname = '/api/cache/live-room-check/' + matchId;
  cacheUrl.search = '';
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return await hit.json() as Record<string, any> | null;
    } catch {
      // Cache failures fall through to the canonical database reader.
    }
  }

  const pending = matchChecks.get(matchId);
  if (pending) return pending;

  const lookup = getPostgresMatchById(matchId).then(async match => {
    if (match && cache) {
      try {
        const projection = {
          id: match.id,
          espn_id: match.espn_id,
          status: match.status,
        };
        await cache.put(cacheKey, new Response(JSON.stringify(projection), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=0, s-maxage=5' },
        }));
      } catch {
        // A cache write fault should not block a valid database result.
      }
    }
    return match;
  }).finally(() => matchChecks.delete(matchId));
  matchChecks.set(matchId, lookup);
  return lookup;
}

/**
 * Same-origin WebSocket entry. The app verifies the canonical database row
 * once at connection time; the room then shares one ESPN poll across viewers.
 */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (env.FACTSPORT_LIVE_FANOUT_BACKEND !== 'websocket' ||
      env.FACTSPORT_FAST_LIVE_BACKEND !== 'postgres' ||
      env.FACTSPORT_MATCH_DETAIL_BACKEND !== 'postgres' ||
      !env.FACTSPORT_LIVE_MATCH_ROOMS) return unavailable();
  if (!UUID.test(params.id)) return unavailable(400);
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return unavailable(426);

  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return unavailable(403);

  const requestedProtocols = (request.headers.get('sec-websocket-protocol') || '').split(',').map(value => value.trim());
  if (!requestedProtocols.includes(LIVE_SCORE_WS_PROTOCOL)) return unavailable(400);
  const roomIdentity = parseLiveScoreRoomProtocol(requestedProtocols.find(value => value.startsWith('factsport.match.')));
  if (!roomIdentity || !UUID.test(roomIdentity.matchId) || !ESPN_ID.test(roomIdentity.espnId)) return unavailable(400);

  let match: Record<string, any> | null;
  try {
    match = await getRoomMatch(request, params.id);
  } catch {
    return unavailable();
  }
  if (!match || String(match.id).toLowerCase() !== params.id.toLowerCase() ||
      String(match.id).toLowerCase() !== roomIdentity.matchId.toLowerCase() ||
      String(match.espn_id || '') !== roomIdentity.espnId || !ESPN_ID.test(roomIdentity.espnId) ||
      !isLiveScoreStatus(match.status)) return unavailable(409);

  try {
    const roomId = env.FACTSPORT_LIVE_MATCH_ROOMS.idFromName(`match:${match.id}`);
    return await env.FACTSPORT_LIVE_MATCH_ROOMS.get(roomId).fetch(request);
  } catch {
    return unavailable();
  }
}
