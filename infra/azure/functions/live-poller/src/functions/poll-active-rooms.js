import { app } from '@azure/functions';
import { randomUUID } from 'node:crypto';
import {
  DISPATCH_HEARTBEAT_MS,
  ESPN_ID_PATTERN,
  LEASE_PATTERN,
  POLL_TOKEN_PATTERN,
  ROOM_POLL_INTERVAL_SECONDS,
  ROOM_POLL_LOCK_MS,
  UUID_PATTERN,
  deleteRoomIfLeaseMatches,
  enqueueRoomPoll,
  getActiveRoomsTable,
  isTerminalSummary,
  readEspnSummary,
  sendSnapshotToCloudflare,
  summarySignature,
} from '../live-poller.js';

function parseRoomMessage(value) {
  try {
    const room = typeof value === 'string' ? JSON.parse(value) : value;
    const parsed = {
      matchId: String(room?.matchId || ''),
      espnId: String(room?.espnId || ''),
      leaseId: String(room?.leaseId || ''),
      pollToken: String(room?.pollToken || ''),
    };
    return UUID_PATTERN.test(parsed.matchId) && ESPN_ID_PATTERN.test(parsed.espnId) &&
      LEASE_PATTERN.test(parsed.leaseId) && POLL_TOKEN_PATTERN.test(parsed.pollToken)
      ? parsed : null;
  } catch {
    return null;
  }
}

function isTableConflict(error) {
  return Number(error?.statusCode) === 409 || Number(error?.statusCode) === 412;
}

async function getRoom(table, matchId) {
  return table.getEntity('rooms', matchId).catch(error => {
    if (Number(error?.statusCode) === 404) return null;
    throw error;
  });
}

async function patchRoom(table, data, room) {
  return table.updateEntity(data, 'Merge', {
    etag: room.etag,
  });
}

app.storageQueue('pollActiveLiveRoom', {
  queueName: process.env.FACTSPORT_LIVE_POLL_QUEUE || 'factsport-live-room-polls',
  connection: 'AzureWebJobsStorage',
  handler: async (message, context) => {
    const roomIdentity = parseRoomMessage(message);
    if (!roomIdentity) {
      context.warn('Discarding malformed live room poll message.');
      return;
    }

    let table;
    try { table = await getActiveRoomsTable(); }
    catch (error) {
      context.error('Live poll registry unavailable.', String(error?.name || 'Error'));
      throw error;
    }

    const startedAt = Date.now();
    let room;
    try { room = await getRoom(table, roomIdentity.matchId); }
    catch (error) {
      context.error('Live poll room lookup failed.', String(error?.name || 'Error'));
      throw error;
    }
    if (!room || room.leaseId !== roomIdentity.leaseId || room.espnId !== roomIdentity.espnId ||
        room.pollToken !== roomIdentity.pollToken) return;
    if (Number(room.pollLockUntil || 0) > startedAt) return;
    if (Number(room.leaseExpiresAt || 0) <= startedAt) {
      await deleteRoomIfLeaseMatches(table, roomIdentity, roomIdentity.leaseId);
      return;
    }

    const claimedToken = randomUUID();
    try {
      await patchRoom(table, {
        partitionKey: 'rooms',
        rowKey: roomIdentity.matchId,
        leaseId: roomIdentity.leaseId,
        pollToken: claimedToken,
        pollDueAt: 0,
        pollLockUntil: startedAt + ROOM_POLL_LOCK_MS,
        lastPolledAt: startedAt,
      }, room);
    } catch (error) {
      if (isTableConflict(error)) return;
      context.error('Live poll room lock failed.', String(error?.name || 'Error'));
      throw error;
    }

    try {
      const summary = await readEspnSummary(roomIdentity.espnId);
      const signatureHash = summarySignature(summary, roomIdentity.espnId);
      const lastDispatchedAt = Number(room.lastDispatchedAt || 0);
      const changed = signatureHash !== String(room.signatureHash || '');
      const heartbeatDue = Date.now() - lastDispatchedAt >= DISPATCH_HEARTBEAT_MS;

      const current = await getRoom(table, roomIdentity.matchId);
      if (!current || current.leaseId !== roomIdentity.leaseId || current.pollToken !== claimedToken) return;

      if (changed || heartbeatDue) {
        const observedAt = new Date().toISOString();
        const response = await sendSnapshotToCloudflare(roomIdentity, summary, observedAt);
        if (response.status === 410) {
          await deleteRoomIfLeaseMatches(table, roomIdentity, roomIdentity.leaseId);
          return;
        }
        if (!response.ok) throw new Error(`cloudflare_ingest_http_${response.status}`);
      }

      if (isTerminalSummary(summary)) {
        await deleteRoomIfLeaseMatches(table, roomIdentity, roomIdentity.leaseId);
        return;
      }

      const completedAt = Date.now();
      const afterIngest = await getRoom(table, roomIdentity.matchId);
      if (!afterIngest || afterIngest.leaseId !== roomIdentity.leaseId || afterIngest.pollToken !== claimedToken) return;
      const nextPollToken = randomUUID();
      const nextPollDelaySeconds = Math.max(0, Math.round(
        (ROOM_POLL_INTERVAL_SECONDS * 1_000 - (completedAt - startedAt)) / 1_000,
      ));
      try {
        await patchRoom(table, {
          partitionKey: 'rooms',
          rowKey: roomIdentity.matchId,
          leaseId: roomIdentity.leaseId,
          signatureHash: changed ? signatureHash : String(room.signatureHash || ''),
          lastDispatchedAt: changed || heartbeatDue ? completedAt : Number(room.lastDispatchedAt || 0),
          lastPolledAt: completedAt,
          pollDueAt: completedAt + nextPollDelaySeconds * 1_000,
          leaseExpiresAt: changed || heartbeatDue
            ? completedAt + 120_000
            : Number(room.leaseExpiresAt || completedAt + 120_000),
          pollToken: nextPollToken,
          pollLockUntil: 0,
          pollFailureCount: 0,
        }, afterIngest);
      } catch (error) {
        if (!isTableConflict(error)) throw error;
        return;
      }

      await enqueueRoomPoll(roomIdentity, nextPollDelaySeconds, nextPollToken);
    } catch (error) {
      context.warn('Live room poll failed; scheduling bounded retry.', roomIdentity.matchId, String(error?.name || 'Error'));
      const failedAt = Date.now();
      const latest = await getRoom(table, roomIdentity.matchId).catch(() => null);
      if (!latest || latest.leaseId !== roomIdentity.leaseId) return;
      if (Number(latest.pollLockUntil || 0) > failedAt && latest.pollToken !== claimedToken) return;
      const failures = Math.min(5, Number(latest.pollFailureCount || 0) + 1);
      const retryDelaySeconds = Math.min(30, ROOM_POLL_INTERVAL_SECONDS * (2 ** Math.max(0, failures - 1)));
      const retryPollToken = randomUUID();
      try {
        await patchRoom(table, {
          partitionKey: 'rooms',
          rowKey: roomIdentity.matchId,
          leaseId: roomIdentity.leaseId,
          pollLockUntil: 0,
          lastPolledAt: failedAt,
          pollDueAt: failedAt + retryDelaySeconds * 1_000,
          pollToken: retryPollToken,
          pollFailureCount: failures,
        }, latest);
        await enqueueRoomPoll(roomIdentity, retryDelaySeconds, retryPollToken);
      } catch (retryError) {
        context.error('Live room retry scheduling failed.', roomIdentity.matchId, String(retryError?.name || 'Error'));
        throw retryError;
      }
    }
  },
});
