import postgres from 'postgres';
import { normalizeEspnScoreboardEvent, findUniqueEspnFixtureCandidate,
  FACTSPORT_ESPN_SOCCER_COMPETITIONS } from '../lib/ingestion/factsport-espn-reconciliation.mjs';

const COMPETITIONS = FACTSPORT_ESPN_SOCCER_COMPETITIONS;
const COMPETITION_FILTER = `(${Object.keys(COMPETITIONS)
  .map(league => `'${league.replaceAll("'", "''")}'`).join(',')})`;

async function tokenValid(expected, actual) {
  if (!expected || !actual || expected.length > 4096 || actual.length > 4096) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
    crypto.subtle.digest('SHA-256', enc.encode(actual)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

function dayKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

function groupFixturesByLeagueAndDay(fixtures) {
  const groups = new Map();
  for (const fixture of fixtures) {
    const day = dayKey(fixture.match_date);
    if (!day) continue;
    const key = fixture.league + '|' + day;
    if (!groups.has(key)) groups.set(key, { key, league: fixture.league, day, fixtures: [] });
    groups.get(key).fixtures.push(fixture);
  }
  return groups;
}

export default {
  async fetch(request, env) {
    let sql;
    let stage = 'request_validation';
    try {
      const url = new URL(request.url);
      if (request.method !== 'GET' || url.pathname !== '/__internal/reconciliation-preview') {
        return new Response('Not found', { status: 404 });
      }
      stage = 'authorization';
      const auth = request.headers.get('Authorization') || '';
      if (!(await tokenValid(env.FACTSPORT_PREVIEW_TOKEN || '',
        auth.startsWith('Bearer ') ? auth.slice(7) : ''))) {
        return new Response('Not found', { status: 404 });
      }
      if (!env.FACTSPORT_HYPERDRIVE?.connectionString) {
        return Response.json({ ok: false, error: 'hyperdrive_missing' }, { status: 503 });
      }
      stage = 'database_connect';
      sql = postgres(env.FACTSPORT_HYPERDRIVE.connectionString, {
        max: 1, fetch_types: false, prepare: true, connect_timeout: 10, idle_timeout: 5,
      });
      stage = 'database_identity';
      const [identity] = await sql`SELECT current_database() AS database, current_user AS role`;
      if (identity.database !== 'factsport_v2' || identity.role !== 'factsport_v2_reader') {
        return Response.json({ ok: false, error: 'unexpected_database_identity' }, { status: 503 });
      }
      stage = 'fixture_query';
      // Build only from the module-owned competition allowlist; no request text enters this fragment.
      const fixtures = await sql`
        SELECT id::text, league, home_team, away_team, match_date,
          espn_id, source, status, points_distributed
        FROM public.matches
        WHERE league IN ${sql.unsafe(COMPETITION_FILTER)}
          AND match_date >= now() - interval '2 days'
          AND match_date < now() + interval '5 days'
          AND espn_id IS NULL
          AND source = 'football-data'
          AND points_distributed = false
          AND status IN ('SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED')
        ORDER BY match_date ASC
        LIMIT 500
      `;
      const diagnosticFixtures = await sql`
        SELECT league, home_team, away_team, match_date, espn_id, source, status, points_distributed
        FROM public.matches
        WHERE league IN ${sql.unsafe(COMPETITION_FILTER)}
          AND match_date >= now() - interval '2 days'
          AND match_date < now() + interval '5 days'
        ORDER BY match_date ASC
        LIMIT 1000
      `;
      const fixtureGroups = groupFixturesByLeagueAndDay(fixtures);
      const diagnosticFixtureGroups = groupFixturesByLeagueAndDay(diagnosticFixtures);
      const groups = [...fixtureGroups.values()];
      stage = 'espn_scoreboards';
      const providerResults = await mapLimit(groups, 3, async group => {
        const code = COMPETITIONS[group.league];
        const api = new URL(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard`);
        api.searchParams.set('dates', group.day);
        api.searchParams.set('limit', '1000');
        try {
          const response = await fetch(api.toString(), {
            headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) return { group, error: 'espn_http_' + response.status, events: [] };
          const body = await response.json();
          if (!Array.isArray(body.events)) return { group, error: 'invalid_scoreboard_payload', events: [] };
          return { group, events: body.events };
        } catch {
          return { group, error: 'espn_fetch_failed', events: [] };
        }
      });
      stage = 'candidate_matching';
      const proposals = [];
      const noMatchDiagnostics = [];
      const reviewCandidates = [];
      let normalizedEvents = 0, noMatch = 0, ambiguous = 0;
      const providerErrors = [];
      for (const result of providerResults) {
        if (result.error) {
          providerErrors.push({ league: result.group.league, date: result.group.day, error: result.error });
          continue;
        }
        for (const raw of result.events) {
          const event = normalizeEspnScoreboardEvent(raw, result.group.league);
          if (!event) continue;
          normalizedEvents++;
          const candidate = findUniqueEspnFixtureCandidate(event, fixtures.filter(f=>f.league===event.league));
          for(const item of candidate.reviewCandidates||[]) if(reviewCandidates.length<40)reviewCandidates.push({league:event.league,home:event.home_team,away:event.away_team,fixtureHome:item.fixture.home_team,fixtureAway:item.fixture.away_team,reason:item.reason,kickoffDeltaMinutes:item.kickoffDeltaMinutes,homeScore:item.homeScore,awayScore:item.awayScore});
          if (candidate.outcome === 'no_match') {
            noMatch++;
            if (noMatchDiagnostics.length < 12) {
              const nearbyRows = diagnosticFixtureGroups.get(result.group.key)?.fixtures || result.group.fixtures;
              const nearestFixtures = nearbyRows.map(fixture => {
                const kickoff = Date.parse(fixture.match_date);
                return Number.isFinite(kickoff) ? {
                  home_team: fixture.home_team,
                  away_team: fixture.away_team,
                  match_date: new Date(kickoff).toISOString(),
                  kickoff_delta_minutes: Math.round((event.kickoff_ms - kickoff) / 60000),
                  source: fixture.source,
                  status: fixture.status,
                  linked: Boolean(fixture.espn_id),
                  points_distributed: fixture.points_distributed === true,
                } : null;
              }).filter(Boolean).sort((a, b) =>
                Math.abs(a.kickoff_delta_minutes) - Math.abs(b.kickoff_delta_minutes))
                .slice(0, 3);
              noMatchDiagnostics.push({
                league: event.league,
                espn: { home_team: event.home_team, away_team: event.away_team,
                  kickoff: new Date(event.kickoff_ms).toISOString() },
                nearestFixtures,
              });
            }
          }
          else if (candidate.outcome === 'ambiguous') ambiguous++;
          else proposals.push({
            fixture_id: candidate.candidate.id,
            espn_id: event.espn_id,
            league: event.league,
            home_team: event.home_team,
            away_team: event.away_team,
            match_date: candidate.candidate.match_date,
            kickoff_delta_minutes: Math.round((event.kickoff_ms - Date.parse(candidate.candidate.match_date)) / 60000),
            espn_status: event.status,
            home_score: event.home_score,
            away_score: event.away_score,
          });
        }
      }
      const fixtureCounts = new Map(), eventCounts = new Map();
      for (const proposal of proposals) {
        fixtureCounts.set(proposal.fixture_id, (fixtureCounts.get(proposal.fixture_id) || 0) + 1);
        eventCounts.set(proposal.espn_id, (eventCounts.get(proposal.espn_id) || 0) + 1);
      }
      const unique = proposals.filter(p => fixtureCounts.get(p.fixture_id) === 1 && eventCounts.get(p.espn_id) === 1);
      ambiguous += proposals.length - unique.length;
      stage = 'response';
      return Response.json({
        ok: providerErrors.length === 0,
        dryRun: true,
        writesPerformed: 0,
        database: 'factsport_v2',
        role: 'factsport_v2_reader',
        fixtureRowsScanned: fixtures.length,
        diagnosticFixtureRowsScanned: diagnosticFixtures.length,
        scoreboardGroupsChecked: groups.length,
        normalizedEspnEvents: normalizedEvents,
        uniqueCandidateCount: unique.length,
        noMatchDiagnostics,
        ambiguousCount: ambiguous,
        noMatchCount: noMatch,
        providerErrors,
        reviewCandidates,
        candidates: unique.slice(0, 100),
        candidatesTruncated: unique.length > 100,
      }, { status: providerErrors.length ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      const errorName = error && typeof error === 'object' && 'name' in error ? String(error.name) : 'unknown';
      return Response.json({ ok: false, error: 'reconciliation_preview_failed', stage,
        errorName: /^[A-Za-z0-9_]{1,40}$/.test(errorName) ? errorName : 'unknown',
        sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      // A pool shutdown error must not replace a useful preview response with an
      // opaque Cloudflare 1101/HTTP 500 after the read-only request has finished.
      if (sql) {
        try { await sql.end(); } catch { /* preserve the sanitized preview result */ }
      }
    }
  },
};
