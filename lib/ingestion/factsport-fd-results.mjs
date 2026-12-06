import sourcePolicy from '../match-source-policy.cjs';

const { decideScoreUpdate } = sourcePolicy;

export const RESULT_COMPETITIONS = new Set([
  'PL', 'PD', 'BL1', 'SA', 'FL1', 'CL', 'EC', 'WC', 'CLI',
]);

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

  const scores = scorePair(raw.score?.fullTime);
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
  };
}

export function planFootballDataResult(match, update, nowMs = Date.now()) {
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
