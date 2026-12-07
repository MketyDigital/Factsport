import { app } from '@azure/functions';
import { randomUUID } from 'node:crypto';
import {
  ROOM_RECOVERY_STALE_MS,
  deleteRoomIfLeaseMatches,
  enqueueRoomPoll,
  getActiveRoomsTable,
} from '../live-poller.js';

app.timer('recoverStalledLiveRoomPolls', {
  schedule: '0 * * * * *',
  handler: async (_timer, context) => {
    let table;
    try { table = await getActiveRoomsTable(); }
    catch (error) {
      context.error('Live poll recovery registry unavailable.', String(error?.name || 'Error'));
      return;
    }

    const now = Date.now();
    for await (const room of table.listEntities({ queryOptions: { filter: "PartitionKey eq 'rooms'" } })) {
      const matchId = String(room.rowKey || '');
      const espnId = String(room.espnId || '');
      const leaseId = String(room.leaseId || '');
      const pollLockUntil = Number(room.pollLockUntil || 0);
      const pollDueAt = Number(room.pollDueAt || 0);
      const lastPolledAt = Number(room.lastPolledAt || 0);
      const leaseExpiresAt = Number(room.leaseExpiresAt || 0);
      if (!matchId || !espnId || !leaseId) continue;
      if (!leaseExpiresAt || leaseExpiresAt <= now) {
        try { await deleteRoomIfLeaseMatches(table, { matchId, espnId, leaseId }, leaseId); }
        catch (error) { context.warn('Expired live room cleanup failed.', matchId, String(error?.name || 'Error')); }
        continue;
      }
      if (pollLockUntil > now) continue;
      if (pollDueAt && now - pollDueAt < ROOM_RECOVERY_STALE_MS) continue;
      if (!pollDueAt && lastPolledAt && now - lastPolledAt < ROOM_RECOVERY_STALE_MS) continue;

      const pollToken = randomUUID();
      try {
        await table.updateEntity({
          partitionKey: 'rooms',
          rowKey: matchId,
          leaseId,
          pollToken,
          pollDueAt: now,
          pollLockUntil: 0,
        }, 'Merge', { etag: room.etag });
        await enqueueRoomPoll({ matchId, espnId, leaseId }, 0, pollToken);
      } catch (error) {
        if (Number(error?.statusCode) === 409 || Number(error?.statusCode) === 412) continue;
        context.warn('Live poll recovery enqueue failed.', matchId, String(error?.name || 'Error'));
      }
    }
  },
});
