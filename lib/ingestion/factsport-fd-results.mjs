import sourcePolicy from '../match-source-policy.cjs';
import { FACTSPORT_FD_SCHEDULE_CODES } from './factsport-schedule.mjs';

const { decideScoreUpdate } = sourcePolicy;

// Reuse the exact Free-tier allowlist used for fixture schedules. The result
// worker issues one bounded /matches request per run, never per fixture.
export const RESULT_COMPETITIONS = new Set(FACTSPORT_FD_SCHEDULE_CODES);
export const FOOTBALL_DATA_RESULT_LOOKBACK_DAYS = 45;

// One request per five-minute invocation, never multiple provider calls.
// Two recent sweeps per 15 minutes; the third advances one historical slice.
// Six historical slices cover days -45 through -7 with exclusive dateTo.
export function footballDataResultWindow(now = new Date(), recentOnly = false) {
  const slot = Math.floor(now.getTime() / 300_000);
  const historical = !recentOnly && slot % 3 === 0;
  const index = Math.floor(slot / 3) % 6;
  const from = historical ? -Math.min(FOOTBALL_DATA_RESULT_LOOKBACK_DAYS, 7 * (index + 2)) : -7;
  const to = historical ? -7 * (index + 1) : 1;
  const day = offset => new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10);
  return { dateFrom: day(from), dateTo: day(to), historical };
}

const LIVE_PROVIDER_STATES = new Set(['IN_PLAY', 'PAUSED']);
const FINAL_PROVIDER_STATES = new Set(['FINISHED', 'AWARDED']);

function nonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function scorePair(score) {
  const home = nonNegativeInteger(score?.home);
  const away = nonNegativeInteger(score?.away);
  return home === null || away === null ? null : { homeScore: home, awayScore: away };
}

export function normalizeFootballDataResult(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isSafeInteger(raw.id) || raw.id <= 0) return null;
  const competitionCode = raw.competition?.code;
  if (!RESULT_COMPETITIONS.has(competitionCode)) return null;

  const providerStatus = String(raw.status || '').toUpperCase();
  const status = LIVE_PROVIDER_STATES.has(providerStatus)
    ? (providerStatus === 'PAUSED' ? 'HT' : 'LIVE')
    : FINAL_PROVIDER_STATES.has(providerStatus) ? 'FT' : null;
  if (!status) return null;

  const isFinal = FINAL_PROVIDER_STATES.has(providerStatus);
  const scores = scorePair(isFinal ? raw.score?.fullTime : raw.score?.fullTime);
  if (!scores) return null;

  const observedAtMs = typeof raw.lastUpdated === 'string'
    ? Date.parse(raw.lastUpdated) : Number.NaN;
  return {
    apiId: String(raw.id),
    competitionCode,
    providerStatus,
    status,
    homeScore: scores.homeScore,
    awayScore: scores.awayScore,
    observedAtMs: Number.isFinite(observedAtMs) ? observedAtMs : null,
    final: isFinal,
  };
}

/** A Football-data final may be used only after two separated, identical observations. */
export function isConfirmedFootballDataFinal(match, update, candidate, nowMs = Date.now()) {
  if (!match || !update || !candidate || update.final !== true ||
      !FINAL_PROVIDER_STATES.has(update.providerStatus) ||
      !Number.isFinite(update.observedAtMs) || update.observedAtMs > nowMs + 60_000 ||
      !Number.isFinite(Date.parse(match.match_date)) ||
      update.observedAtMs < Date.parse(match.match_date) - 5 * 60_000 ||
      candidate.provider_status !== update.providerStatus ||
      Number(candidate.home_score) !== update.homeScore ||
      Number(candidate.away_score) !== update.awayScore ||
      Number(candidate.observation_count) < 2 ||
      nowMs - Date.parse(candidate.first_observed_at) < 4 * 60_000) return false;
  return true;
}

export function planFootballDataResult(match, update, nowMs = Date.now(), options = {}) {
  if (!match || !update || String(match.api_id || '') !== update.apiId ||
      match.source !== 'football-data') {
    return { action: 'ignore', reason: 'canonical-source-or-id-mismatch' };
  }

  if (['LIVE', 'HT'].includes(update.status)) {
    const observedAt = update.observedAtMs;
    if (!Number.isFinite(observedAt) || observedAt > nowMs + 60_000 ||
        nowMs - observedAt > 15 * 60_000) {
      return { action: 'ignore', reason: 'stale-or-undated-live-snapshot' };
    }
  }

  if (match.espn_id && ['LIVE', 'HT'].includes(update.status)) {
    return { action: 'ignore', reason: 'espn-live-authority' };
  }

  if (match.espn_id && update.status === 'FT') {
    if (!['FT', 'FINISHED', 'AET', 'PEN', 'AWARDED'].includes(String(match.status || '').toUpperCase()) ||
        match.final_result_provider !== 'espn') {
      return { action: 'ignore', reason: 'espn-final-not-confirmed' };
    }
    if (nonNegativeInteger(match.home_score) === null || nonNegativeInteger(match.away_score) === null) {
      return { action: 'ignore', reason: 'espn-final-score-incomplete' };
    }
    if (nonNegativeInteger(match.home_score) === update.homeScore &&
        nonNegativeInteger(match.away_score) === update.awayScore) {
      return { action: 'ignore', reason: 'final-already-verified' };
    }
    if (options.finalConfirmed !== true) {
      return { action: 'ignore', reason: 'final-awaiting-confirmation' };
    }
    return { action: 'apply', reason: 'verified-final-score-correction', scoresOnly: true };
  }

  const decision = decideScoreUpdate({
    status: match.status,
    homeScore: match.home_score,
    awayScore: match.away_score,
    espnId: match.espn_id,
  }, {
    status: update.status,
    homeScore: update.homeScore,
    awayScore: update.awayScore,
  }, 'football-data');

  if (decision.action === 'apply' &&
      (nonNegativeInteger(match.home_score) !== null || nonNegativeInteger(match.away_score) !== null) &&
      ((nonNegativeInteger(match.home_score) !== null && update.homeScore < match.home_score) ||
       (nonNegativeInteger(match.away_score) !== null && update.awayScore < match.away_score))) {
    return { action: 'review', reason: 'possible-score-regression' };
  }

  if (decision.action === 'apply' && match.points_distributed === true) {
    return { action: 'ignore', reason: 'settled-match-immutable' };
  }
  if (decision.action === 'apply' && match.status === update.status &&
      match.home_score === update.homeScore && match.away_score === update.awayScore) {
    return { action: 'ignore', reason: 'already-in-sync' };
  }
  return decision;
}
