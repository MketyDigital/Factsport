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
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SUMMARY_BYTES = 1_250_000;
const POLL_INTERVAL_MS = 3_000;
const RECOVERY_POLL_MS = 15_000;
const AZURE_INITIAL_GRACE_MS = 5_000;
// A one-minute Azure baseline keeps room-level Durable Object request volume
// small; ESPN changes are still forwarded as soon as the 3-second poll sees them.
const AZURE_STALE_AFTER_MS = 90_000;
const AZURE_ACTIVATION_RETRY_MS = 30_000;

/** One SQLite-backed room per canonical match. It reads ESPN; it never writes match data. */
export class LiveMatchFanout {
  constructor(state, env = {}) {
    this.state = state;
    this.env = env || {};
  }

  azurePrimaryEnabled() {
    return this.env.FACTSPORT_LIVE_AZURE_PRIMARY === 'true' && this.azurePollerConfigured();
  }

  azurePollerConfigured() {
    const url = String(this.env.FACTSPORT_LIVE_POLL_ROOM_URL || '');
    const token = String(this.env.FACTSPORT_LIVE_SYNC_TOKEN || '');
    return url.startsWith('https://') && token.length >= 32;
  }

  defer(promise) {
    if (typeof this.state.waitUntil === 'function') this.state.waitUntil(promise);
    else promise.catch(() => {});
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/ingest' && request.method === 'POST') return this.ingestAzureSnapshot(request);
    if (url.pathname === '/snapshot' && request.method === 'GET') return this.recoverSnapshot(url);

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

    const socketsBeforeJoin = this.state.getWebSockets().length;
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
    if (socketsBeforeJoin === 0) await this.state.storage.put('roomIdentity', roomIdentity);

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

    if (socketsBeforeJoin === 0 && this.azurePrimaryEnabled()) {
      this.defer(this.announceAzureRoom('activate', roomIdentity));
    }

    // Azure normally delivers snapshots and liveness pings. If it does not
    // activate or send a first snapshot, the room starts ESPN fallback after a
    // short grace period. With Azure disabled, preserve the direct path.
    const currentAlarm = await this.state.storage.getAlarm();
    if (!currentAlarm) {
      await this.state.storage.setAlarm(Date.now() + (this.azurePrimaryEnabled() ? AZURE_INITIAL_GRACE_MS : 50));
    }

    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': LIVE_SCORE_WS_PROTOCOL },
    });
  }

  // Only called through the application route after canonical match verification.
  // An HTTP-only viewer must not create an independent ESPN polling loop.
  async recoverSnapshot(url) {
    const matchId=url.searchParams.get('matchId')||'';
    const espnId=url.searchParams.get('espnId')||'';
    const headers={'Cache-Control':'no-store'};
    const unavailable=()=>Response.json({error:'Live snapshot temporarily unavailable.'},{status:503,headers});
    if(!ROOM_MATCH_ID.test(matchId)||!ESPN_ID.test(espnId))return unavailable();
    const read=async()=>{
      const saved=await this.state.storage.get('latest');
      const frame=saved?.frame;
      if(frame?.data?.id!==matchId||frame.data.espn_id!==espnId)return null;
      const observed=Date.parse(frame.data.observedAt||'');
      const age=Date.now()-observed;
      return Number.isFinite(age)&&age>=-5000&&age<=65_000?frame:null;
    };
    const cached=await read();
    if(cached&&(Date.now()-Date.parse(cached.data.observedAt)<=RECOVERY_POLL_MS||this.state.getWebSockets().length>0))return Response.json(cached.data,{headers});
    // An active room already owns the provider poll; let its alarm/Azure
    // watchdog recover it, rather than issuing duplicate provider requests.
    if(this.state.getWebSockets().length>0)return unavailable();
    if(!this.recoveryPending){
      this.recoveryPending=(async()=>{
        const last=Number(await this.state.storage.get('recoveryAttemptAt')||0);
        if(Date.now()-last<RECOVERY_POLL_MS)return await read();
        await this.state.storage.put('recoveryAttemptAt',Date.now());
        if(this.state.getWebSockets().length>0)return await read();
        try{
          const summary=await this.fetchEspnSummary(espnId);
          const frame=createLiveScoreFrame(normalizeLegacyEspnSummary(summary,espnId),matchId,espnId,new Date().toISOString());
          // Do not replace newer data that arrived during the provider call.
          const current=await read();
          if(current&&Date.parse(current.data.observedAt)>Date.parse(frame.data.observedAt))return current;
          await this.state.storage.put('latest',{frame,signature:liveScoreFrameSignature(frame),scoreSignature:liveScorePulseSignature(frame)});
          return frame;
        }catch{return await read();}
      })().finally(()=>{this.recoveryPending=null;});
    }
    const frame=await this.recoveryPending;
    return frame?Response.json(frame.data,{headers}):unavailable();
  }

  async announceAzureRoom(action, identity, existingLeaseId = '') {
    if (!this.azurePollerConfigured() || (action === 'activate' && !this.azurePrimaryEnabled())) return false;
    let leaseId = existingLeaseId;
    if (action === 'activate') {
      leaseId = leaseId || crypto.randomUUID();
      await this.state.storage.put('azureLeaseId', leaseId);
      await this.state.storage.put('azurePollerActive', false);
    } else if (!leaseId) {
      leaseId = await this.state.storage.get('azureLeaseId');
    }
    if (!leaseId || !UUID_V4.test(String(leaseId))) return false;

    try {
      const response = await fetch(this.env.FACTSPORT_LIVE_POLL_ROOM_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.FACTSPORT_LIVE_SYNC_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action, ...identity, leaseId }),
        signal: AbortSignal.timeout(2_000),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`azure_room_http_${response.status}`);

      const currentLease = await this.state.storage.get('azureLeaseId');
      if (action === 'activate' && currentLease === leaseId && this.state.getWebSockets().length > 0) {
        await this.state.storage.put('azurePollerActive', true);
        const lastSeen = Number(await this.state.storage.get('azureLastSeenAt') || 0);
        const grace = lastSeen && Date.now() - lastSeen < AZURE_STALE_AFTER_MS
          ? AZURE_STALE_AFTER_MS
          : AZURE_INITIAL_GRACE_MS;
        await this.state.storage.setAlarm(Date.now() + grace);
      } else if (action === 'activate' && currentLease === leaseId) {
        this.defer(this.announceAzureRoom('deactivate', identity, leaseId));
      } else if (action === 'deactivate' && currentLease === leaseId) {
        await this.clearAzureRoomState();
      }
      return true;
    } catch {
      if (action === 'activate' && await this.state.storage.get('azureLeaseId') === leaseId) {
        await this.state.storage.put('azurePollerActive', false);
        await this.state.storage.put('azureActivationRetryAt', Date.now() + AZURE_ACTIVATION_RETRY_MS);
      }
      return false;
    }
  }

  async clearAzureRoomState() {
    await this.state.storage.delete('azureLeaseId');
    await this.state.storage.delete('azurePollerActive');
    await this.state.storage.delete('azureActivationRetryAt');
    await this.state.storage.delete('azureLastSeenAt');
  }

  async endAzureRoom(identity) {
    const leaseId = await this.state.storage.get('azureLeaseId');
    if (!leaseId || !this.azurePollerConfigured()) return;
    await this.announceAzureRoom('deactivate', identity, leaseId);
  }

  async ingestAzureSnapshot(request) {
    if (!this.azurePollerConfigured()) return new Response('Not found.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (!this.azurePrimaryEnabled()) return new Response('Room polling is disabled.', { status: 410, headers: { 'Cache-Control': 'no-store' } });
    const declaredLength = Number(request.headers.get('content-length') || 0);
    if (declaredLength > MAX_SUMMARY_BYTES + 20_000) return new Response('Invalid update.', { status: 413 });

    let payload;
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_SUMMARY_BYTES + 20_000) return new Response('Invalid update.', { status: 413 });
      payload = JSON.parse(raw);
    } catch {
      return new Response('Invalid update.', { status: 400 });
    }

    const matchId = String(payload?.matchId || '');
    const espnId = String(payload?.espnId || '');
    const leaseId = String(payload?.leaseId || '');
    const observedAtValue = Date.parse(String(payload?.observedAt || ''));
    if (!ROOM_MATCH_ID.test(matchId) || !ESPN_ID.test(espnId) || !UUID_V4.test(leaseId) ||
        !payload?.summary || typeof payload.summary !== 'object' || Array.isArray(payload.summary) ||
        !Number.isFinite(observedAtValue) || observedAtValue > Date.now() + 5_000 || Date.now() - observedAtValue > 30_000) {
      return new Response('Invalid update.', { status: 400 });
    }

    const sockets = this.state.getWebSockets();
    if (!sockets.length) {
      await this.state.storage.deleteAlarm();
      return new Response('Room is inactive.', { status: 410 });
    }
    const room = sockets[0].deserializeAttachment();
    if (room?.matchId !== matchId || room?.espnId !== espnId ||
        sockets.some(socket => {
          const attachment = socket.deserializeAttachment();
          return attachment?.matchId !== matchId || attachment?.espnId !== espnId;
        })) {
      return new Response('Room identity mismatch.', { status: 409 });
    }
    if (await this.state.storage.get('azureLeaseId') !== leaseId) {
      return new Response('Room lease expired.', { status: 410 });
    }

    try {
      const terminal = await this.processSummary(payload.summary, matchId, espnId, new Date(observedAtValue).toISOString());
      await this.state.storage.put('azureLastSeenAt', Date.now());
      await this.state.storage.delete('azureActivationRetryAt');
      if (await this.state.storage.get('failedPolls')) await this.state.storage.delete('failedPolls');
      if (terminal) await this.state.storage.deleteAlarm();
      else await this.state.storage.setAlarm(Date.now() + AZURE_STALE_AFTER_MS);
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return new Response('Live update temporarily unavailable.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  }

  async alarm() {
    const sockets = this.state.getWebSockets();
    if (sockets.length === 0) {
      await this.state.storage.deleteAlarm();
      const identity = await this.state.storage.get('roomIdentity');
      const leaseId = await this.state.storage.get('azureLeaseId');
      await this.clearAzureRoomState();
      if (identity && leaseId) this.defer(this.announceAzureRoom('deactivate', identity, leaseId));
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

    const now = Date.now();
    const lastAzureSeenAt = Number(await this.state.storage.get('azureLastSeenAt') || 0);
    if (this.azurePrimaryEnabled() && lastAzureSeenAt && now - lastAzureSeenAt < AZURE_STALE_AFTER_MS) {
      await this.state.storage.setAlarm(lastAzureSeenAt + AZURE_STALE_AFTER_MS);
      return;
    }

    if (this.azurePrimaryEnabled()) {
      const retryAt = Number(await this.state.storage.get('azureActivationRetryAt') || 0);
      if (now >= retryAt) {
        const leaseId = await this.state.storage.get('azureLeaseId');
        await this.state.storage.put('azureActivationRetryAt', now + AZURE_ACTIVATION_RETRY_MS);
        this.defer(this.announceAzureRoom('activate', attachment, leaseId));
      }
    }

    // Direct ESPN polling is only the fallback when Azure is disabled or its
    // most recent update exceeded the watchdog. The room still owns one shared
    // subscription regardless of the number of connected viewers.
    const startedAt = Date.now();
    try {
      const summary = await this.fetchEspnSummary(espnId);
      const terminal = await this.processSummary(summary, matchId, espnId, new Date().toISOString());
      if (await this.state.storage.get('failedPolls')) await this.state.storage.delete('failedPolls');
      if (terminal) {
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

  async fetchEspnSummary(espnId) {
    const response = await fetch(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=' + encodeURIComponent(espnId),
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3_500), cache: 'no-store' },
    );
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (!response.ok || declaredLength > MAX_SUMMARY_BYTES) throw new Error('espn_summary_unavailable');
    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_SUMMARY_BYTES) throw new Error('espn_summary_too_large');
    return JSON.parse(raw);
  }

  async processSummary(summary, matchId, espnId, observedAt) {
    const normalized = normalizeLegacyEspnSummary(summary, espnId);
    const frame = createLiveScoreFrame(normalized, matchId, espnId, observedAt);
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
    // Clocks are interpolated in the browser. During direct fallback, persist
    // and fan out a baseline at most every 30s; Azure's healthy path sends one
    // baseline per minute. Match facts and events still publish on change.
    if (fullChanged || scoreChanged || needsFreshFull || needsFreshScore || heartbeatDue) {
      await this.state.storage.put('latest', { signature, scoreSignature, frame });
    }
    if (fullFrame || scoreFrame) this.broadcastChanges(fullFrame, scoreFrame);
    return isTerminalLiveScoreStatus(normalized.status);
  }

  webSocketMessage(_socket, _message) {
    // The live feed is server-to-client only; ignore viewer messages.
  }

  async webSocketClose(socket, code, reason) {
    const identity = socket.deserializeAttachment();
    try { socket.close(code, reason); } catch { /* already closed */ }
    if (this.state.getWebSockets().length === 0) {
      await this.state.storage.deleteAlarm();
      await this.state.storage.delete('azureLastSeenAt');
      await this.state.storage.delete('azurePollerActive');
      await this.state.storage.delete('azureActivationRetryAt');
      if (identity) this.defer(this.endAzureRoom(identity));
    }
  }

  async webSocketError(socket) {
    const identity = socket.deserializeAttachment();
    try { socket.close(1011, 'Live connection error'); } catch { /* already closed */ }
    if (this.state.getWebSockets().length === 0) {
      await this.state.storage.deleteAlarm();
      await this.state.storage.delete('azureLastSeenAt');
      await this.state.storage.delete('azurePollerActive');
      await this.state.storage.delete('azureActivationRetryAt');
      if (identity) this.defer(this.endAzureRoom(identity));
    }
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
