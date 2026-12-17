import {normalizeMatchClock} from './public-match-clock.mjs';
const LIVE_STATUSES = new Set(['LIVE', 'IN', 'IN_PLAY', '1H', '2H', 'HT', 'HALFTIME', 'ET', 'P', 'PENALTIES']);
const TERMINAL_STATUSES = new Set(['FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD', 'CANCELLED', 'CANCELED', 'POSTPONED']);
const ESPN_ID = /^[a-zA-Z0-9_-]{1,32}$/;
export const LIVE_SCORE_WS_PROTOCOL = 'factsport.live.v1';
export const LIVE_SCORE_HEARTBEAT_MS = 30_000;

export function liveScoreRoomProtocol(matchId, espnId, mode = 'score') {
  return `factsport.match.${matchId}.${espnId}.${mode}`;
}

export function parseLiveScoreRoomProtocol(value) {
  const prefix = 'factsport.match.';
  if (!String(value || '').startsWith(prefix)) return null;
  const identity = String(value).slice(prefix.length);
  const firstSeparator = identity.indexOf('.');
  const lastSeparator = identity.lastIndexOf('.');
  if (firstSeparator < 1 || lastSeparator <= firstSeparator) return null;
  const mode = identity.slice(lastSeparator + 1);
  if (mode !== 'score' && mode !== 'full') return null;
  const espnId = identity.slice(firstSeparator + 1, lastSeparator);
  if (!ESPN_ID.test(espnId)) return null;
  return {
    matchId: identity.slice(0, firstSeparator),
    espnId,
    mode,
  };
}

export function isLiveScoreStatus(value) {
  return LIVE_STATUSES.has(String(value || '').trim().toUpperCase());
}

export function isTerminalLiveScoreStatus(value) {
  return TERMINAL_STATUSES.has(String(value || '').trim().toUpperCase());
}

/**
 * Keep the fan-out frame small and limited to the public live match projection.
 * Broadcast minute changes immediately; seconds and fetch timestamps do not
 * trigger per-poll fanout. The existing heartbeat refreshes seconds anchors.
 */
export function createLiveScoreFrame(normalized, matchId, espnId, observedAt = new Date().toISOString()) {
  return {
    type: 'snapshot',
    data: {
      id: matchId,
      espn_id: espnId,
      status: normalized.status,
      home_score: normalized.home_score,
      away_score: normalized.away_score,
      displayClock: normalized.displayClock || '',
      stats: normalized.stats || {},
      lineups: normalized.lineups || {},
      events: normalized.events || normalized.match_events || [],
      match_events: normalized.events || normalized.match_events || [],
      venue: normalized.venue || null,
      referees: normalized.referees || [],
      source: 'espn_fast',
      observedAt,
      stale: false,
    },
  };
}

function minuteSignature(value) {
  const clock=normalizeMatchClock(value);
  return clock.includes(':')?clock.split(':')[0]+"'":clock;
}

export function liveScoreFrameSignature(frame) {
  const { data } = frame;
  return JSON.stringify({
    status: data.status,
    home_score: data.home_score,
    away_score: data.away_score,
    minute: minuteSignature(data.displayClock),
    stats: data.stats,
    lineups: data.lineups,
    events: data.events,
    venue: data.venue,
    referees: data.referees,
  });
}

export function createLiveScorePulse(frame) {
  const { data } = frame;
  const stats = data.stats || {};
  return {
    type: 'snapshot',
    data: {
      id: data.id,
      espn_id: data.espn_id,
      status: data.status,
      home_score: data.home_score,
      away_score: data.away_score,
      displayClock: data.displayClock,
      stats: {
        home_penalties: stats.home_penalties ?? null,
        away_penalties: stats.away_penalties ?? null,
        home_ht: stats.home_ht ?? null,
        away_ht: stats.away_ht ?? null,
        aggregate: stats.aggregate ?? null,
      },
      source: data.source,
      observedAt: data.observedAt,
      stale: data.stale,
    },
  };
}

export function liveScorePulseSignature(frame) {
  const { data } = createLiveScorePulse(frame);
  return JSON.stringify({
    status: data.status,
    home_score: data.home_score,
    away_score: data.away_score,
    minute: minuteSignature(data.displayClock),
    stats: data.stats,
  });
}

export function isLiveScoreHeartbeatDue(observedAt, now = Date.now()) {
  const lastSentAt = Date.parse(String(observedAt || ''));
  return !Number.isFinite(lastSentAt) || now - lastSentAt >= LIVE_SCORE_HEARTBEAT_MS;
}

export function failedPollDelayMs(failures) {
  const count = Math.max(0, Math.min(4, Number(failures) || 0));
  return Math.min(30_000, 3_000 * (2 ** count));
}
