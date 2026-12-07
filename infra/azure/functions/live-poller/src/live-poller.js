import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { TableClient } from '@azure/data-tables';
import { QueueClient } from '@azure/storage-queue';

export const ACTIVE_ROOMS_TABLE = process.env.FACTSPORT_LIVE_ROOMS_TABLE || 'FactsportLiveRooms';
export const LIVE_POLL_QUEUE = process.env.FACTSPORT_LIVE_POLL_QUEUE || 'factsport-live-room-polls';
export const ESPN_SUMMARY_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=';
export const ESPN_ID_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const LEASE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const POLL_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
export const MAX_SUMMARY_BYTES = 1_250_000;
export const DISPATCH_HEARTBEAT_MS = 60_000;
export const ROOM_POLL_INTERVAL_SECONDS = 3;
export const ROOM_POLL_LOCK_MS = 15_000;
export const ROOM_RECOVERY_STALE_MS = 20_000;

let tableClientPromise;
let pollQueueClientPromise;

export function isAuthorized(request) {
  const expected = process.env.FACTSPORT_LIVE_SYNC_TOKEN || '';
  const authorization = request.headers.get('authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (expected.length < 32 || supplied.length < 32 || expected.length > 4096 || supplied.length > 4096) return false;
  const left = createHash('sha256').update(expected, 'utf8').digest();
  const right = createHash('sha256').update(supplied, 'utf8').digest();
  return timingSafeEqual(left, right);
}

export async function getActiveRoomsTable() {
  if (!tableClientPromise) {
    tableClientPromise = (async () => {
      const connectionString = process.env.AzureWebJobsStorage || '';
      if (!connectionString) throw new Error('live_poller_storage_unconfigured');
      const table = TableClient.fromConnectionString(connectionString, ACTIVE_ROOMS_TABLE);
      try {
        await table.createTable();
      } catch (error) {
        if (Number(error?.statusCode) !== 409) throw error;
      }
      return table;
    })();
  }
  return tableClientPromise;
}

export async function getLivePollQueue() {
  if (!pollQueueClientPromise) {
    pollQueueClientPromise = (async () => {
      const connectionString = process.env.AzureWebJobsStorage || '';
      if (!connectionString) throw new Error('live_poller_storage_unconfigured');
      const queue = new QueueClient(connectionString, LIVE_POLL_QUEUE);
      await queue.createIfNotExists();
      return queue;
    })();
  }
  return pollQueueClientPromise;
}

export async function enqueueRoomPoll(room, delaySeconds = 0, pollToken) {
  const queue = await getLivePollQueue();
  const message = Buffer.from(JSON.stringify({
    matchId: room.matchId,
    espnId: room.espnId,
    leaseId: room.leaseId,
    pollToken: pollToken || randomUUID(),
  }), 'utf8').toString('base64');
  await queue.sendMessage(message, {
    visibilityTimeout: Math.max(0, Math.min(60, Math.ceil(delaySeconds))),
    messageTimeToLive: 7 * 24 * 60 * 60,
  });
}

export async function readEspnSummary(espnId) {
  if (!ESPN_ID_PATTERN.test(String(espnId || ''))) throw new Error('invalid_espn_id');
  const response = await fetch(ESPN_SUMMARY_URL + encodeURIComponent(espnId), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(2_500),
    cache: 'no-store',
  });
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (!response.ok || declaredLength > MAX_SUMMARY_BYTES) throw new Error(`espn_http_${response.status || 0}`);
  const raw = await response.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_SUMMARY_BYTES) throw new Error('espn_summary_too_large');
  const summary = JSON.parse(raw);
  if (!summary?.header?.competitions?.[0]) throw new Error('espn_summary_unavailable');
  return summary;
}

function stableSignatureProjection(summary) {
  const competition = summary.header?.competitions?.[0] || {};
  const status = competition.status || {};
  return {
    competition: {
      id: competition.id || null,
      competitors: (competition.competitors || []).map(team => ({
        id: team.id || team.team?.id || null,
        homeAway: team.homeAway || null,
        score: team.score ?? null,
        shootoutScore: team.shootoutScore ?? null,
        linescores: team.linescores || null,
      })),
      status: {
        state: status.type?.state || null,
        description: status.type?.description || null,
        detail: status.type?.detail || null,
        period: status.period ?? null,
      },
      series: summary.header?.series || null,
    },
    boxscore: summary.boxscore || null,
    commentary: (summary.commentary || []).map(event => ({
      id: event.id || event.play?.id || null,
      time: event.time?.displayValue || null,
      text: event.text || null,
      type: event.play?.type?.text || null,
      participants: (event.play?.participants || []).map(person => person.athlete?.id || person.athlete?.displayName || null),
    })),
    gameInfo: summary.gameInfo || null,
    predictor: summary.predictor || null,
  };
}

export function summarySignature(summary) {
  return createHash('sha256').update(JSON.stringify(stableSignatureProjection(summary)), 'utf8').digest('hex');
}

export function isTerminalSummary(summary) {
  const state = String(summary?.header?.competitions?.[0]?.status?.type?.state || '').toLowerCase();
  const description = String(summary?.header?.competitions?.[0]?.status?.type?.description || '').toLowerCase();
  return state === 'post' || ['final', 'full time', 'finished', 'ended', 'after extra time', 'after penalties'].includes(description);
}

export async function sendSnapshotToCloudflare(room, summary, observedAt) {
  const endpoint = process.env.FACTSPORT_LIVE_INGEST_URL || '';
  const token = process.env.FACTSPORT_LIVE_SYNC_TOKEN || '';
  if (!endpoint.startsWith('https://') || token.length < 32) throw new Error('live_ingest_endpoint_unconfigured');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      matchId: room.matchId,
      espnId: room.espnId,
      leaseId: room.leaseId,
      observedAt,
      summary,
    }),
    signal: AbortSignal.timeout(2_500),
    cache: 'no-store',
  });
  return response;
}

export async function deleteRoomIfLeaseMatches(table, room, leaseId = room.leaseId) {
  try {
    const current = await table.getEntity('rooms', room.matchId);
    if (current.leaseId !== leaseId) return false;
    await table.deleteEntity('rooms', room.matchId);
    return true;
  } catch (error) {
    if (Number(error?.statusCode) === 404) return false;
    throw error;
  }
}
