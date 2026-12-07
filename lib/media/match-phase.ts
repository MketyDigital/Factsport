const SCHEDULED_STATUSES = new Set([
  'PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED',
]);

const FINISHED_STATUSES = new Set([
  'FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD',
]);

/** A match is finished only when a provider reports a terminal match status. */
export function isFinishedMatchStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && FINISHED_STATUSES.has(status.trim().toUpperCase());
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
