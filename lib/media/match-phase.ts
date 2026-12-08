const SCHEDULED_STATUSES = new Set([
  'PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED',
]);

const LIVE_STATUSES = new Set([
  'LIVE', 'IN_PLAY', 'IN', '1H', '2H', 'HT', 'HALFTIME', 'HALF TIME', 'HALF-TIME',
  'ET', 'EXTRA TIME', 'P', 'PENALTIES', 'PAUSED', 'SUSPENDED',
]);

const FINISHED_STATUSES = new Set([
  'FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD',
]);

const HALF_TIME_STATUSES = new Set(['HT', 'HALFTIME', 'HALF TIME', 'HALF-TIME']);
const PAUSED_STATUSES = new Set(['PAUSED', 'SUSPENDED']);

/** Normalize common provider states before classifying a match as in progress. */
export function isLiveMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && LIVE_STATUSES.has(status.trim().toUpperCase());
}

/** A match is finished only when a provider reports a terminal match status. */
export function isFinishedMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && FINISHED_STATUSES.has(status.trim().toUpperCase());
}

/** Keep halftime-specific labels consistent across Media match widgets. */
export function isHalfTimeMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && HALF_TIME_STATUSES.has(status.trim().toUpperCase());
}

/** Distinguish paused and suspended live fixtures from ordinary play. */
export function isPausedMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && PAUSED_STATUSES.has(status.trim().toUpperCase());
}

/** A non-stale scheduled state can be shown as an upcoming fixture. */
export function isScheduledMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && SCHEDULED_STATUSES.has(status.trim().toUpperCase());
}

// A scheduled match that has been stale for this long needs a confirmed status
// before the public page calls it upcoming or unlocks date-based playback.
export const SCHEDULED_MATCH_GRACE_MS = 6 * 60 * 60 * 1000;

export function isStaleScheduledMatch(
  status: string | null | undefined,
  matchDate: string | Date | null | undefined,
  now = Date.now(),
): boolean {
  if (typeof status !== 'string' || !SCHEDULED_STATUSES.has(status.trim().toUpperCase())) return false;
  if (!matchDate) return false;

  const kickoff = new Date(matchDate).getTime();
  return Number.isFinite(kickoff) && now - kickoff > SCHEDULED_MATCH_GRACE_MS;
}
