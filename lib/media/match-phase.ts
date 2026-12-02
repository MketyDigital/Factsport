const SCHEDULED_STATUSES = new Set([
  'PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED',
]);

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
