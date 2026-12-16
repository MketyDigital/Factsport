// Shared browser request dedupe and per-tab WebSocket sharing for the V2 live path.
// The Durable Object room owns the one ESPN poll per active canonical match;
// browser REST requests are batch-only canonical status checks, never per-viewer ESPN polls.
import { LIVE_SCORE_WS_PROTOCOL, liveScoreRoomProtocol } from '@/lib/live/live-score-fanout.mjs';

const MATCH_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCORE_SNAPSHOT_CACHE_MS = 8_000;
let activeScoreSnapshot: Promise<any> | null = null;
let cachedScoreSnapshot: any = null;
let scoreSnapshotExpiresAt = 0;

type LiveListener = (data: any) => void;
type LiveChannel = {
    matchId: string;
    espnId: string;
    mode: 'score' | 'full';
    listeners: Map<LiveListener, 'score' | 'full'>;
    socket: WebSocket | null;
    reconnectTimer: number | null;
    reconnectDelay: number;
    lastData: any;
    onVisibilityChange: () => void;
};

const liveChannels = new Map<string, LiveChannel>();

export const fetchLiveMatchDeduplicated = async (_espnId: string | null, matchId?: string | null) => {
    if (!matchId || !MATCH_UUID.test(matchId)) {
        return { error: 'A canonical match identity is required for V2 fast live scores.' };
    }
    const snapshot = await fetchLiveScoreSnapshotDeduplicated();
    if (!Array.isArray(snapshot?.matches)) return { error: 'Live score snapshot temporarily unavailable.' };
    const row = snapshot.matches.find((match: any) => String(match?.id) === String(matchId));
    return row ? {
        ...row,
        displayClock: row.display_clock || '',
        observedAt: row.source_updated_at || null,
        // The batch endpoint intentionally has no commentary. Omit, not [].
        ...(Array.isArray(row.match_events)?{events:row.match_events}:{}),
        source: 'postgres_snapshot',
        stale: true,
    } : { error: 'Match is not in the current public score snapshot.' };
};

/** One bounded batch read for slow schedule/final status checks in a tab. */
export function fetchLiveScoreSnapshotDeduplicated() {
    if (cachedScoreSnapshot && Date.now() < scoreSnapshotExpiresAt) return Promise.resolve(cachedScoreSnapshot);
    if (activeScoreSnapshot) return activeScoreSnapshot;

    activeScoreSnapshot = fetch('/api/media/live-scores', {
        cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10000),
    }).then(async response => {
        if (!response.ok) return { error: 'Live score snapshot temporarily unavailable.' };
        const data = await response.json();
        if (!Array.isArray(data?.matches)) return { error: 'Live score snapshot temporarily unavailable.' };
        cachedScoreSnapshot = data;
        scoreSnapshotExpiresAt = Date.now() + SCORE_SNAPSHOT_CACHE_MS;
        return data;
    }).catch(() => ({ error: 'Live score snapshot temporarily unavailable.' }))
      .finally(() => { activeScoreSnapshot = null; });
    return activeScoreSnapshot;
}

function publish(channel: LiveChannel, data: any) {
    if (!data || typeof data !== 'object' || data.error) return;
    channel.lastData = data;
    channel.listeners.forEach((_mode, listener) => listener(data));
}

function scheduleReconnect(channel: LiveChannel) {
    if (document.hidden || channel.listeners.size === 0 || channel.reconnectTimer !== null) return;
    const delay = channel.reconnectDelay;
    channel.reconnectDelay = Math.min(30_000, channel.reconnectDelay * 2);
    channel.reconnectTimer = window.setTimeout(() => {
        channel.reconnectTimer = null;
        connect(channel);
    }, delay);
}

function connect(channel: LiveChannel) {
    if (document.hidden || channel.listeners.size === 0 || channel.socket) return;

    const socketUrl = new URL(`/api/media/live/matches/${encodeURIComponent(channel.matchId)}/stream`, window.location.origin);
    socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    let socket: WebSocket;
    try {
        socket = new WebSocket(socketUrl.toString(), [
            LIVE_SCORE_WS_PROTOCOL,
            liveScoreRoomProtocol(channel.matchId, channel.espnId, channel.mode),
        ]);
    } catch {
        scheduleReconnect(channel);
        return;
    }
    channel.socket = socket;

    socket.onopen = () => {
        if (channel.socket !== socket) return;
        channel.reconnectDelay = 1_000;
    };
    socket.onmessage = event => {
        if (channel.socket !== socket || typeof event.data !== 'string') return;
        try {
            const message = JSON.parse(event.data);
            if (message?.type === 'snapshot' && message.data?.id === channel.matchId) publish(channel, message.data);
        } catch {
            // Ignore malformed frames; the socket reconnect path remains available.
        }
    };
    socket.onerror = () => {
        try { socket.close(); } catch { /* close callback schedules recovery */ }
    };
    socket.onclose = () => {
        if (channel.socket !== socket) return;
        channel.socket = null;
        if (channel.listeners.size === 0) return;
        scheduleReconnect(channel);
    };
}

function restartChannel(channel: LiveChannel) {
    if (channel.reconnectTimer !== null) clearTimeout(channel.reconnectTimer);
    channel.reconnectTimer = null;
    const previous = channel.socket;
    channel.socket = null;
    if (previous) {
        previous.onclose = null;
        previous.onerror = null;
        try { previous.close(1000, 'Live subscription mode changed'); } catch { /* already closed */ }
    }
    connect(channel);
}

function switchChannelMode(channel: LiveChannel, mode: 'score' | 'full') {
    if (channel.mode === mode) return;
    channel.mode = mode;
    restartChannel(channel);
}

/**
 * Join the shared live room for a canonical match. Multiple widgets in one
 * browser tab share one socket per match, using the richer detail mode only
 * while at least one detail view is subscribed; viewers share the ESPN poll.
 */
export function subscribeLiveMatch(
    matchId: string | null | undefined,
    espnId: string | null | undefined,
    listener: LiveListener,
    mode: 'score' | 'full' = 'score',
) {
    if (!matchId || !MATCH_UUID.test(matchId) || !espnId || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
        return () => {};
    }

    const channelKey = matchId;
    let channel = liveChannels.get(channelKey);
    if (!channel) {
        channel = {
            matchId,
            espnId,
            mode,
            listeners: new Map(),
            socket: null,
            reconnectTimer: null,
            reconnectDelay: 1_000,
            lastData: null,
            onVisibilityChange: () => {},
        };
        channel.onVisibilityChange = () => {
            if (document.hidden) {
                if (channel!.reconnectTimer !== null) {
                    clearTimeout(channel!.reconnectTimer);
                    channel!.reconnectTimer = null;
                }
                channel!.socket?.close(1000, 'Tab hidden');
            } else {
                connect(channel!);
            }
        };
        liveChannels.set(channelKey, channel);
        document.addEventListener('visibilitychange', channel.onVisibilityChange);
    }

    if (channel.espnId !== espnId) {
        channel.espnId = espnId;
        restartChannel(channel);
    }
    channel.listeners.set(listener, mode);
    if (mode === 'full') switchChannelMode(channel, 'full');
    else if (channel.mode === 'full' && !Array.from(channel.listeners.values()).includes('full')) {
        switchChannelMode(channel, 'score');
    }
    if (channel.lastData) listener(channel.lastData);
    if (!channel.socket) connect(channel);

    return () => {
        channel!.listeners.delete(listener);
        if (channel!.listeners.size > 0) {
            const anyFullListener = Array.from(channel!.listeners.values()).includes('full');
            if (!anyFullListener && channel!.mode === 'full') switchChannelMode(channel!, 'score');
            return;
        }
        if (channel!.reconnectTimer !== null) clearTimeout(channel!.reconnectTimer);
        channel!.reconnectTimer = null;
        document.removeEventListener('visibilitychange', channel!.onVisibilityChange);
        const socket=channel!.socket;
        channel!.socket = null;
        if(socket){socket.onopen=null;socket.onmessage=null;socket.onclose=null;socket.onerror=null;try{socket.close(1000,'No active viewers');}catch{}}
        liveChannels.delete(channelKey);
    };
}

// Full-detail recovery only when the shared room is unavailable. One in-flight
// read per match per tab, with the canonical projection cached at the edge.
const pendingDetails = new Map<string, Promise<any>>();
export function fetchStoredMatchDetailDeduplicated(matchId?:string|null) {
    if(!matchId || !MATCH_UUID.test(matchId))return Promise.resolve(null);
    const pending=pendingDetails.get(matchId);
    if(pending)return pending;
    const request=fetch('/api/media/live/matches/'+encodeURIComponent(matchId)+ '?recovery=1',{
        cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)
    }).then(async response=>response.ok?await response.json():null)
      .catch(()=>null).finally(()=>pendingDetails.delete(matchId));
    pendingDetails.set(matchId,request);
    return request;
}
