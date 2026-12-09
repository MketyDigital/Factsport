import { app } from '@azure/functions';
import {
  ESPN_ID_PATTERN,
  LEASE_PATTERN,
  UUID_PATTERN,
  enqueueRoomPoll,
  getActiveRoomsTable,
  isAuthorized,
} from '../live-poller.js';
import { randomUUID } from 'node:crypto';

async function getRoom(table, matchId) {
  return table.getEntity('rooms', matchId).catch(error => {
    if (Number(error?.statusCode) === 404) return null;
    throw error;
  });
}

app.http('liveRoomActivity', {
  route: 'media/live-room',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: async request => {
    if (!isAuthorized(request)) return { status: 404, jsonBody: { error: 'Unavailable.' } };

    let body;
    try {
      const declaredLength = Number(request.headers.get('content-length') || 0);
      if (declaredLength > 8_192) return { status: 413, jsonBody: { error: 'Invalid room activity.' } };
      const raw = await request.text();
      if (Buffer.byteLength(raw, 'utf8') > 8_192) return { status: 413, jsonBody: { error: 'Invalid room activity.' } };
      body = JSON.parse(raw);
    }
    catch { return { status: 400, jsonBody: { error: 'Invalid room activity.' } }; }

    const action = String(body?.action || '');
    const matchId = String(body?.matchId || '');
    const espnId = String(body?.espnId || '');
    const leaseId = String(body?.leaseId || '');
    if (!['activate', 'deactivate'].includes(action)) {
      return { status: 400, jsonBody: { error: 'invalid_room_activity', reason: 'invalid_action' } };
    }
    if (!UUID_PATTERN.test(matchId)) {
      return { status: 400, jsonBody: { error: 'invalid_room_activity', reason: 'invalid_match_id' } };
    }
    if (!LEASE_PATTERN.test(leaseId)) {
      return { status: 400, jsonBody: { error: 'invalid_room_activity', reason: 'invalid_lease_id' } };
    }
    // A deactivate operation only needs the room and lease identity. ESPN linkage
    // is required only when creating or refreshing the active polling lease.
    if (action === 'activate' && !ESPN_ID_PATTERN.test(espnId)) {
      return { status: 400, jsonBody: { error: 'invalid_room_activity', reason: 'invalid_espn_id' } };
    }

    try {
      const table = await getActiveRoomsTable();
      if (action === 'activate') {
        const current = await getRoom(table, matchId);
        if (current?.leaseId === leaseId && current.espnId === espnId) {
          const now = Date.now();
          const leaseExpired = Number(current.leaseExpiresAt || 0) <= now;
          const pollDueAt = Number(current.pollDueAt || 0);
          const pollLockUntil = Number(current.pollLockUntil || 0);
          if (!leaseExpired && (pollLockUntil > now || (pollDueAt > 0 && now - pollDueAt < 20_000))) {
            return { status: 204 };
          }
          const pollToken = randomUUID();
          await table.updateEntity({
            partitionKey: 'rooms',
            rowKey: matchId,
            leaseId,
            pollToken,
            pollDueAt: now,
            leaseExpiresAt: now + 120_000,
            pollLockUntil: 0,
          }, 'Merge', { etag: current.etag });
          await enqueueRoomPoll({ matchId, espnId, leaseId }, 0, pollToken);
          return { status: 204 };
        }

        const pollToken = randomUUID();
        await table.upsertEntity({
          partitionKey: 'rooms',
          rowKey: matchId,
          espnId,
          leaseId,
          signatureHash: '',
          lastDispatchedAt: 0,
          lastPolledAt: 0,
          pollDueAt: Date.now(),
          leaseExpiresAt: Date.now() + 120_000,
          pollToken,
          pollLockUntil: 0,
          pollFailureCount: 0,
        }, 'Replace');
        await enqueueRoomPoll({ matchId, espnId, leaseId }, 0, pollToken);
      } else {
        const current = await getRoom(table, matchId);
        if (current?.leaseId === leaseId) await table.deleteEntity('rooms', matchId);
      }
      return { status: 204 };
    } catch (error) {
      // Keep storage details and connection information out of the response.
      return { status: 503, jsonBody: { error: 'Live room registry temporarily unavailable.' } };
    }
  },
});
