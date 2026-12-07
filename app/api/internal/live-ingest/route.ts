import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ESPN_ID = /^[a-zA-Z0-9_-]{1,32}$/;
const LEASE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 1_400_000;
const NO_STORE = { 'Cache-Control': 'no-store' };

async function authorized(request: Request) {
  const bindings = env as unknown as Record<string, unknown>;
  const expected = typeof bindings.FACTSPORT_LIVE_SYNC_TOKEN === 'string'
    ? bindings.FACTSPORT_LIVE_SYNC_TOKEN : '';
  const authorization = request.headers.get('authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (expected.length < 32 || expected.length > 4096 || supplied.length < 32 || supplied.length > 4096) return false;
  const encoder = new TextEncoder();
  const [expectedHash, suppliedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
  ]);
  const left = new Uint8Array(expectedHash);
  const right = new Uint8Array(suppliedHash);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function POST(request: Request) {
  if (!await authorized(request)) return NextResponse.json({ error: 'Unavailable.' }, { status: 404, headers: NO_STORE });
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return NextResponse.json({ error: 'Invalid update.' }, { status: 413, headers: NO_STORE });

  let payload: Record<string, any>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Invalid update.' }, { status: 413, headers: NO_STORE });
    }
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid update.' }, { status: 400, headers: NO_STORE });
  }

  const matchId = String(payload?.matchId || '');
  const espnId = String(payload?.espnId || '');
  const leaseId = String(payload?.leaseId || '');
  const observedAt = Date.parse(String(payload?.observedAt || ''));
  if (!UUID.test(matchId) || !ESPN_ID.test(espnId) || !LEASE_ID.test(leaseId) ||
      !payload?.summary || typeof payload.summary !== 'object' || Array.isArray(payload.summary) ||
      !Number.isFinite(observedAt) || observedAt > Date.now() + 5_000 || Date.now() - observedAt > 30_000) {
    return NextResponse.json({ error: 'Invalid update.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const rooms = env.FACTSPORT_LIVE_MATCH_ROOMS;
    if (!rooms) return NextResponse.json({ error: 'Live update temporarily unavailable.' }, { status: 503, headers: NO_STORE });
    const roomId = rooms.idFromName(`match:${matchId}`);
    const room = rooms.get(roomId);
    const response = await room.fetch(new Request('https://factsport.internal/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, espnId, leaseId, observedAt: new Date(observedAt).toISOString(), summary: payload.summary }),
    }));
    return new Response(response.body, { status: response.status, headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Live update temporarily unavailable.' }, { status: 503, headers: NO_STORE });
  }
}
