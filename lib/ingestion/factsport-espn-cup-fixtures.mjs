import { normalizeEspnScoreboardEvent, findUniqueEspnFixtureCandidate } from './factsport-espn-reconciliation.mjs';

const SCHEDULE_STATUSES = new Set(['SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED']);

export function isLegacyFakeEspnFixture(homeTeam, awayTeam) {
  const names = `${homeTeam || ''} ${awayTeam || ''}`.toLowerCase();
  return names.includes(' u1') || names.includes(' u2') || names.includes('esports') || names.includes('women');
}

/**
 * Plan ESPN-only scheduled rows after checking existing football-data fixtures.
 * Exact one-to-one candidates are left for the ESPN linker; ambiguous candidates
 * are never inserted. The input rows only contain data safe for a schedule insert.
 */
export function planEspnCupFixtureImports(fixtures, rawEvents, league, fromMs, toMs) {
  const existing = Array.isArray(fixtures) ? fixtures : [];
  const events = (Array.isArray(rawEvents) ? rawEvents : [])
    .map(raw => normalizeEspnScoreboardEvent(raw, league)).filter(Boolean);
  const alreadyLinked = new Set(existing.map(row => row?.espn_id).filter(Boolean).map(String));
  const candidates = [];
  let ignoredStatus = 0, ignoredFake = 0, ignoredOutsideWindow = 0, alreadyLinkedCount = 0, ambiguousCount = 0;

  for (const event of events) {
    if (alreadyLinked.has(event.espn_id)) { alreadyLinkedCount++; continue; }
    if (event.status !== 'PRE_MATCH' || !SCHEDULE_STATUSES.has(event.status)) { ignoredStatus++; continue; }
    if (isLegacyFakeEspnFixture(event.home_team, event.away_team)) { ignoredFake++; continue; }
    if (event.kickoff_ms < fromMs || event.kickoff_ms > toMs) { ignoredOutsideWindow++; continue; }
    const result = findUniqueEspnFixtureCandidate(event, existing);
    if (result.outcome === 'unique_candidate') candidates.push({ fixture: result.candidate, event });
    else if (result.outcome === 'ambiguous' || result.reviewCandidates?.length) ambiguousCount++;
    else candidates.push({ fixture: null, event });
  }

  const fixtureCounts = new Map(), eventCounts = new Map();
  for (const proposal of candidates) {
    if (proposal.fixture) fixtureCounts.set(proposal.fixture.id, (fixtureCounts.get(proposal.fixture.id) || 0) + 1);
    eventCounts.set(proposal.event.espn_id, (eventCounts.get(proposal.event.espn_id) || 0) + 1);
  }
  const imports = [];
  let matchedExistingCount = 0;
  for (const proposal of candidates) {
    const { fixture, event } = proposal;
    if (fixture) {
      if (fixtureCounts.get(fixture.id) !== 1 || eventCounts.get(event.espn_id) !== 1) ambiguousCount++;
      else matchedExistingCount++;
      continue;
    }
    if (eventCounts.get(event.espn_id) !== 1) { ambiguousCount++; continue; }
    imports.push({
      espn_id: event.espn_id,
      api_id: null,
      league,
      home_team: event.home_team,
      away_team: event.away_team,
      match_date: new Date(event.kickoff_ms).toISOString(),
      status: 'SCHEDULED',
      home_logo: event.home_logo ?? null,
      away_logo: event.away_logo ?? null,
      source: 'espn',
    });
  }
  return { imports, matchedExistingCount, alreadyLinkedCount, ambiguousCount,
    ignoredStatus, ignoredFake, ignoredOutsideWindow, normalizedEvents: events.length };
}
