import { normalizeLegacyEspnSummary } from '../lib/live/legacy-espn-summary.mjs';
import {
  createLiveScoreFrame,
  createLiveScorePulse,
  failedPollDelayMs,
  isTerminalLiveScoreStatus,
  isLiveScoreHeartbeatDue,
  LIVE_SCORE_WS_PROTOCOL,
  liveScoreFrameSignature,
  liveScorePulseSignature,
  parseLiveScoreRoomProtocol,
} from '../lib/live/live-score-fanout.mjs';

const ROOM_MATCH_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ESPN_ID = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_SUMMARY_BYTES = 1_250_000;
const POLL_INTERVAL_MS = 3_000;

/** One SQLite-backed room per canonical match. It reads ESPN; it never writes match data. */
export class LiveMatchFanout {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const requestedProtocols = (request.headers.get('sec-websocket-protocol') || '').split(',').map(value => value.trim());
    const roomIdentity = parseLiveScoreRoomProtocol(requestedProtocols.find(value => value.startsWith('factsport.match.')));
    const origin = request.headers.get('origin');

    if (!url.pathname.endsWith('/stream') || request.method !== 'GET' ||
        request.headers.get('upgrade')?.toLowerCase() !== 'websocket' ||
        !requestedProtocols.includes(LIVE_SCORE_WS_PROTOCOL) || !roomIdentity ||
        !ROOM_MATCH_ID.test(roomIdentity.matchId) || !ESPN_ID.test(roomIdentity.espnId) ||
        !origin || origin !== url.origin) {
      return new Response('WebSocket subscription is unavailable.', {
        status: 400,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const saved = await this.state.storage.get('latest');
    const failedPolls = await this.state.storage.get('failedPolls');
    const observedAt = Date.parse(saved?.frame?.data?.observedAt || '');
    const isFresh = !failedPolls && Number.isFinite(observedAt) && Date.now() - observedAt <= 6_000;
    const attachment = { ...roomIdentity, needsFreshSnapshot: !isFresh };
    this.state.acceptWebSocket(server, [roomIdentity.mode]);
    server.serializeAttachment(attachment);

    if (saved?.frame) {
      const frame = {
        ...saved.frame,
        data: {
          ...saved.frame.data,
          stale: !isFresh,
        },
      };
      this.send(server, roomIdentity.mode === 'full' ? frame : createLiveScorePulse(frame));
    }

    // Set the alarm before returning the handshake. Concurrent connections to
    // this room then join the same scheduled poll instead of starting their own.
    const currentAlarm = await this.state.storage.getAlarm();
    if (!currentAlarm) await this.state.storage.setAlarm(Date.now() + 50);

    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': LIVE_SCORE_WS_PROTOCOL },
    });
  }

  async alarm() {
    const sockets = this.state.getWebSockets();
    if (sockets.length === 0) {
      await this.state.storage.deleteAlarm();
      return;
    }

    const attachment = sockets[0].deserializeAttachment();
    const matchId = attachment?.matchId;
    const espnId = attachment?.espnId;
    if (!ROOM_MATCH_ID.test(String(matchId || '')) || !ESPN_ID.test(String(espnId || ''))) {
      await this.closeSockets(1011, 'Invalid match room');
      await this.state.storage.deleteAlarm();
      return;
    }

    const startedAt = Date.now();
    try {
      const response = await fetch(
        'https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=' + encodeURIComponent(espnId),
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3_500), cache: 'no-store' },
      );
      const declaredLength = Number(response.headers.get('content-length') || 0);
      if (!response.ok || (declaredLength > MAX_SUMMARY_BYTES)) throw new Error('espn_summary_unavailable');
      const raw = await response.text();
      if (raw.length > MAX_SUMMARY_BYTES) throw new Error('espn_summary_too_large');

      const normalized = normalizeLegacyEspnSummary(JSON.parse(raw), espnId);
      const frame = createLiveScoreFrame(normalized, matchId, espnId);
      const signature = liveScoreFrameSignature(frame);
      const scoreSignature = liveScorePulseSignature(frame);
      const last = await this.state.storage.get('latest');
      const fullChanged = last?.signature !== signature;
      const scoreChanged = last?.scoreSignature !== scoreSignature;
      const heartbeatDue = isLiveScoreHeartbeatDue(last?.frame?.data?.observedAt);
      const sockets = this.state.getWebSockets();
      const needsFreshFull = sockets.some(socket => {
        const attachment = socket.deserializeAttachment();
        return attachment?.mode === 'full' && attachment.needsFreshSnapshot;
      });
      const needsFreshScore = sockets.some(socket => {
        const attachment = socket.deserializeAttachment();
        return attachment?.mode === 'score' && attachment.needsFreshSnapshot;
      });
      const fullFrame = fullChanged || needsFreshFull || heartbeatDue ? frame : null;
      const scoreFrame = scoreChanged || needsFreshScore || heartbeatDue ? createLiveScorePulse(frame) : null;
      // ESPN's clock advances every poll, but sending it to every viewer at
      // 3s multiplies fan-out work by audience size. Send clock baselines at
      // at most every 30s; scores/status/stat changes still go out immediately.
      if (fullChanged || scoreChanged || needsFreshFull || needsFreshScore || heartbeatDue) {
        await this.state.storage.put('latest', { signature, scoreSignature, frame });
      }
      if (fullFrame || scoreFrame) {
        this.broadcastChanges(fullFrame, scoreFrame);
      }
      if (await this.state.storage.get('failedPolls')) await this.state.storage.delete('failedPolls');

      if (isTerminalLiveScoreStatus(normalized.status)) {
        await this.state.storage.deleteAlarm();
        return;
      }
    } catch {
      const failedPolls = (await this.state.storage.get('failedPolls') || 0) + 1;
      await this.state.storage.put('failedPolls', failedPolls);
      const retryDelay = failedPollDelayMs(failedPolls - 1);
      await this.state.storage.setAlarm(Math.max(startedAt + retryDelay, Date.now() + 100));
      return;
    }

    if (this.state.getWebSockets().length > 0) {
      await this.state.storage.setAlarm(Math.max(startedAt + POLL_INTERVAL_MS, Date.now() + 100));
    } else {
      await this.state.storage.deleteAlarm();
    }
  }

  webSocketMessage(_socket, _message) {
    // The live feed is server-to-client only; ignore viewer messages.
  }

  async webSocketClose(socket, code, reason) {
    try { socket.close(code, reason); } catch { /* already closed */ }
    if (this.state.getWebSockets().length === 0) await this.state.storage.deleteAlarm();
  }

  async webSocketError(socket) {
    try { socket.close(1011, 'Live connection error'); } catch { /* already closed */ }
    if (this.state.getWebSockets().length === 0) await this.state.storage.deleteAlarm();
  }

  send(socket, value) {
    try {
      if (socket.readyState === 1) socket.send(JSON.stringify(value));
    } catch {
      try { socket.close(1011, 'Unable to send live update'); } catch { /* ignored */ }
    }
  }

  broadcastChanges(fullFrame, scoreFrame) {
    for (const socket of this.state.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      const frame = attachment?.mode === 'full' ? fullFrame : scoreFrame;
      if (frame) {
        this.send(socket, frame);
        if (attachment.needsFreshSnapshot) {
          socket.serializeAttachment({ ...attachment, needsFreshSnapshot: false });
        }
      }
    }
  }

  async closeSockets(code, reason) {
    for (const socket of this.state.getWebSockets()) {
      try { socket.close(code, reason); } catch { /* already closed */ }
    }
  }
}
