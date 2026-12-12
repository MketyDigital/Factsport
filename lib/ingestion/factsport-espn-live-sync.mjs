import { normalizeEspnScoreboardEvent, findUniqueEspnFixtureCandidate } from './factsport-espn-reconciliation.mjs';

const FINAL = new Set(['FT', 'FINISHED', 'AET', 'PEN', 'AWARDED']);
const LIVE = new Set(['LIVE', 'HT', '1H', '2H', 'ET', 'P']);
const PREMATCH = new Set(['SCHEDULED', 'TBD', 'PRE', 'PRE_MATCH', 'TIMED']);

/** Stable JSON for idempotent comparisons against PostgreSQL JSONB values. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function hasCompleteScore(event) {
  return Number.isSafeInteger(event?.home_score) && event.home_score >= 0 &&
    Number.isSafeInteger(event?.away_score) && event.away_score >= 0;
}

/**
 * Produce only one-to-one ESPN links. A fixture or ESPN event that appears in
 * more than one proposal is excluded from automatic linking.
 */
export function planEspnFixtureLinks(fixtures, rawEvents, league) {
  const events = (Array.isArray(rawEvents) ? rawEvents : [])
    .map(raw => normalizeEspnScoreboardEvent(raw, league)).filter(Boolean);
  const alreadyLinked = new Set((Array.isArray(fixtures) ? fixtures : [])
    .map(fixture => fixture?.espn_id).filter(Boolean).map(String));
  const proposals = [];
  let unmatched = 0, ambiguous = 0;
  for (const event of events) {
    if (alreadyLinked.has(event.espn_id)) continue;
    const result = findUniqueEspnFixtureCandidate(event, fixtures, {allowLive:true});
    if (result.outcome === 'unique_candidate') proposals.push({ fixture: result.candidate, event });
    else if (result.outcome === 'ambiguous') ambiguous++;
    else unmatched++;
  }
  const fixtureCounts = new Map(), eventCounts = new Map();
  for (const proposal of proposals) {
    fixtureCounts.set(proposal.fixture.id, (fixtureCounts.get(proposal.fixture.id) || 0) + 1);
    eventCounts.set(proposal.event.espn_id, (eventCounts.get(proposal.event.espn_id) || 0) + 1);
  }
  const links = proposals.filter(({ fixture, event }) =>
    fixtureCounts.get(fixture.id) === 1 && eventCounts.get(event.espn_id) === 1);
  ambiguous += proposals.length - links.length;
  return { events, links, unmatched, ambiguous };
}

/**
 * Choose a safe update for a row already linked to the exact ESPN event.
 * Existing final scores are immutable here; disagreements are surfaced for
 * the separate football-data.org final-result verification path.
 */
export function decideEspnLiveUpdate(match, event) {
  if (!match || !event || String(match.espn_id || '') !== String(event.espn_id || '')) {
    return { action: 'ignore', reason: 'event-id-mismatch' };
  }
  const current = String(match.status || '').toUpperCase();
  const incoming = String(event.status || '').toUpperCase();
  if (![...FINAL, ...LIVE, ...PREMATCH].some(status => status === incoming)) {
    return { action: 'review', reason: 'unsupported-provider-status' };
  }
  const isCurrentFinal = FINAL.has(current);
  const isIncomingFinal = FINAL.has(incoming);
  const completeScore = hasCompleteScore(event);
  if (isIncomingFinal && !completeScore) {
    return { action: 'ignore', reason: 'finished-without-complete-score' };
  }
  if (isCurrentFinal && !isIncomingFinal) {
    return { action: 'ignore', reason: 'terminal-status-regression' };
  }
  if (isCurrentFinal && isIncomingFinal && completeScore &&
      (match.home_score !== event.home_score || match.away_score !== event.away_score)) {
    return { action: 'review', reason: 'final-score-disagreement' };
  }
  if (PREMATCH.has(incoming) && LIVE.has(current)) {
    return { action: 'ignore', reason: 'live-status-regression' };
  }
  const changes = {};
  if (current !== incoming) changes.status = incoming;
  if (completeScore && (match.home_score !== event.home_score || match.away_score !== event.away_score)) {
    changes.home_score = event.home_score;
    changes.away_score = event.away_score;
  }
  return Object.keys(changes).length
    ? { action: 'apply', changes }
    : { action: 'ignore', reason: 'already-in-sync' };
}

export { hasCompleteScore };
