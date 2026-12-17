import { mergeMatchStats } from '../lib/live/match-statistics.mjs';
/**
 * Protected, on-demand ESPN fixture-link and live-score writer.
 * Logic Apps is the only intended scheduler. This Worker has no Cron trigger.
 */
import postgres from 'postgres';
import { mergeMatchMetadata } from '../lib/ingestion/factsport-match-metadata.mjs';
import { normalizeEspnScoreboardEvent, linkedEspnIdentityMatches, FACTSPORT_ESPN_SOCCER_COMPETITIONS } from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import { planEspnFixtureLinks, decideEspnLiveUpdate, canonicalJson } from '../lib/ingestion/factsport-espn-live-sync.mjs';
import { normalizeLegacyEspnSummary } from '../lib/live/legacy-espn-summary.mjs';
import { normalizeFootballDataResult, planFootballDataResult, isConfirmedFootballDataFinal, RESULT_COMPETITIONS, footballDataResultWindow } from '../lib/ingestion/factsport-fd-results.mjs';

const COMPETITIONS = FACTSPORT_ESPN_SOCCER_COMPETITIONS;
const FINAL = new Set(['FT', 'FINISHED', 'AET', 'PEN', 'AWARDED']);
const LIVE = new Set(['LIVE', 'HT', '1H', '2H', 'ET', 'P']);
const FOOTBALL_DATA_RESULT_LIMIT = 500;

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

function dayKey(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10).replaceAll('-', '') : null;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      out[index] = await fn(items[index]);
    }
  }));
  return out;
}

async function fetchScoreboard(group) {
  const code = COMPETITIONS[group.league];
  const url = new URL(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard`);
  url.searchParams.set('dates', group.day);
  // ESPN scoreboard limit is separate from the Football-Data result query.
  url.searchParams.set('limit', '1000');
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('espn_http_' + response.status);
  const body = await response.json();
  if (!Array.isArray(body.events) || body.events.length >= 1000) throw new Error('invalid_or_truncated_scoreboard_payload');
  return body.events;
}

async function fetchSummary(espnId) {
  const url = new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
  url.searchParams.set('event', espnId);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000), redirect:'manual',
    });
    if (!response.ok || Number(response.headers.get('content-length') || 0) > 1_250_000) return null;
    const text = await response.text();
    if (text.length > 1_250_000) return null;
    return normalizeLegacyEspnSummary(JSON.parse(text), espnId);
  } catch { return null; }
}

async function handleFootballDataResultSync(request, env) {
  let body = {};
  try { body = await request.json(); } catch {
    return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')) {
    return Response.json({ ok: false, error: 'invalid_request' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const apiKey = env.FACTSPORT_FOOTBALL_DATA_KEY || '';
  if (!apiKey) return Response.json({ ok: false, error: 'provider_key_missing' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });

  const now = new Date();
  const url = new URL('https://api.football-data.org/v4/matches');
  // Provider rejects date ranges over ten days. Rotate the 45-day backlog
  // without increasing the request rate; explicit dry-runs use the recent slice.
  const window = footballDataResultWindow(now, body.dryRun !== false);
  url.searchParams.set('dateFrom', window.dateFrom);
  url.searchParams.set('dateTo', window.dateTo);
  url.searchParams.set('competitions', [...RESULT_COMPETITIONS].join(','));
  // The 500-row cap is local validation, not an undocumented provider filter.
  let response;
  try {
    response = await fetch(url, {
      headers: { 'X-Auth-Token': apiKey, Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(20000), redirect:'manual',
    });
  } catch {
    return Response.json({ ok: false, error: 'provider_request_failed' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!response.ok) {
    return Response.json({ ok: false, error: 'provider_request_failed', providerHttpStatus: response.status },
      { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  let providerPayload;
  try {
    const text = await response.text();
    if (text.length > 2_000_000) throw new Error('provider_payload_too_large');
    providerPayload = JSON.parse(text);
  } catch {
    return Response.json({ ok: false, error: 'provider_payload_invalid' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!Array.isArray(providerPayload?.matches) || providerPayload.matches.length > FOOTBALL_DATA_RESULT_LIMIT ||
      providerPayload.matches.length === FOOTBALL_DATA_RESULT_LIMIT ||
      (Number.isSafeInteger(providerPayload?.resultSet?.count) &&
        providerPayload.resultSet.count > providerPayload.matches.length)) {
    return Response.json({ ok: false, error: 'provider_payload_invalid' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const results = providerPayload.matches.map(normalizeFootballDataResult).filter(Boolean);
  const ids = [...new Set(results.map(result => result.apiId))];
  const dryRun = env.FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED !== '1' || body.dryRun !== false;
  let sql;
  try {
    sql = database(env);
    const [identity] = await sql`SELECT current_database() AS database, current_user AS role`;
    if (identity.database !== 'factsport_v2' || identity.role !== 'factsport_v2_espn_writer') {
      return Response.json({ ok: false, error: 'unexpected_database_identity' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const matches = [];
    for (let offset = 0; offset < ids.length; offset += 100) {
      const chunk = ids.slice(offset, offset + 100);
      const rows = await sql`
        SELECT id::text, api_id, espn_id, source, home_score, away_score,
          status, points_distributed, match_date, final_result_provider
        FROM public.matches
        WHERE api_id IN ${sql(chunk)}
          AND source = 'football-data'
      `;
      matches.push(...rows);
    }
    const byApiId = new Map(matches.map(match => [String(match.api_id), match]));
    let applied = 0, proposed = 0, unchanged = 0, ignored = 0, reviewCases = 0;
    let finalCandidatesAwaitingConfirmation = 0;

    for (const update of results) {
      const match = byApiId.get(update.apiId);
      if (!match) { ignored++; continue; }
      if (update.final) {
        let candidate;
        if (dryRun) {
          [candidate] = await sql`
            SELECT provider_status, home_score, away_score, observation_count, first_observed_at
            FROM public.football_data_final_result_candidates WHERE match_id = ${match.id}::uuid
          `;
        } else {
          [candidate] = await sql`
            INSERT INTO public.football_data_final_result_candidates (
              match_id, provider_status, home_score, away_score,
              observation_count, first_observed_at, last_observed_at,
              provider_last_updated_at, updated_at
            ) VALUES (
              ${match.id}::uuid, ${update.providerStatus}, ${update.homeScore}, ${update.awayScore},
              1, now(), now(), ${new Date(update.observedAtMs).toISOString()}, now()
            )
            ON CONFLICT (match_id) DO UPDATE SET
              provider_status = EXCLUDED.provider_status,
              home_score = EXCLUDED.home_score,
              away_score = EXCLUDED.away_score,
              observation_count = CASE
                WHEN public.football_data_final_result_candidates.provider_status = EXCLUDED.provider_status
                  AND public.football_data_final_result_candidates.home_score = EXCLUDED.home_score
                  AND public.football_data_final_result_candidates.away_score = EXCLUDED.away_score
                  AND public.football_data_final_result_candidates.last_observed_at <= now() - interval '4 minutes'
                THEN public.football_data_final_result_candidates.observation_count + 1
                WHEN public.football_data_final_result_candidates.provider_status = EXCLUDED.provider_status
                  AND public.football_data_final_result_candidates.home_score = EXCLUDED.home_score
                  AND public.football_data_final_result_candidates.away_score = EXCLUDED.away_score
                THEN public.football_data_final_result_candidates.observation_count
                ELSE 1 END,
              first_observed_at = CASE
                WHEN public.football_data_final_result_candidates.provider_status = EXCLUDED.provider_status
                  AND public.football_data_final_result_candidates.home_score = EXCLUDED.home_score
                  AND public.football_data_final_result_candidates.away_score = EXCLUDED.away_score
                THEN public.football_data_final_result_candidates.first_observed_at
                ELSE now() END,
              last_observed_at = CASE
                WHEN public.football_data_final_result_candidates.provider_status = EXCLUDED.provider_status
                  AND public.football_data_final_result_candidates.home_score = EXCLUDED.home_score
                  AND public.football_data_final_result_candidates.away_score = EXCLUDED.away_score
                  AND public.football_data_final_result_candidates.last_observed_at <= now() - interval '4 minutes'
                THEN now()
                WHEN public.football_data_final_result_candidates.provider_status = EXCLUDED.provider_status
                  AND public.football_data_final_result_candidates.home_score = EXCLUDED.home_score
                  AND public.football_data_final_result_candidates.away_score = EXCLUDED.away_score
                THEN public.football_data_final_result_candidates.last_observed_at
                ELSE now() END,
              provider_last_updated_at = EXCLUDED.provider_last_updated_at,
              updated_at = now()
            RETURNING provider_status, home_score, away_score, observation_count, first_observed_at
          `;
        }
        const finalConfirmed = isConfirmedFootballDataFinal(match, update, candidate, now.getTime());
        if (!finalConfirmed) {
          finalCandidatesAwaitingConfirmation++;
          ignored++;
          continue;
        }
        if (match.espn_id) {
          // ESPN remains authoritative on linked matches. A stable Football-data
          // disagreement is queued for an authorized Media admin; this poll never
          // changes linked scores or status.
          const decision = planFootballDataResult(match, update, now.getTime(), { finalConfirmed: true });
          if (decision.action !== 'apply') { unchanged++; continue; }
          const [priorResolution] = await sql`
            SELECT resolution_status
            FROM public.match_result_verification_cases
            WHERE match_id = ${match.id}::uuid
              AND provider = 'football-data'
              AND reason = 'final-score-disagreement'
              AND provider_home_score = ${update.homeScore}
              AND provider_away_score = ${update.awayScore}
              AND resolution_status IN ('accepted_provider', 'kept_canonical', 'dismissed')
            ORDER BY resolved_at DESC, id DESC
            LIMIT 1
          `;
          if (priorResolution?.resolution_status === 'kept_canonical' ||
              priorResolution?.resolution_status === 'dismissed') {
            unchanged++;
            continue;
          }
          proposed++;
          reviewCases++;
          if (dryRun) continue;
          await sql`
            INSERT INTO public.match_result_verification_cases (
              match_id, provider, reason, canonical_status,
              canonical_home_score, canonical_away_score, provider_status,
              provider_home_score, provider_away_score
            ) VALUES (
              ${match.id}::uuid, 'football-data', 'final-score-disagreement', ${String(match.status || '')},
              ${match.home_score}, ${match.away_score}, ${update.providerStatus},
              ${update.homeScore}, ${update.awayScore}
            )
            ON CONFLICT (match_id, provider, reason, provider_home_score, provider_away_score)
              WHERE resolution_status = 'open'
            DO UPDATE SET provider_status = EXCLUDED.provider_status,
              last_observed_at = now(),
              observation_count = public.match_result_verification_cases.observation_count + 1
          `;
          unchanged++;
          continue;
        }

        // Unlinked fixtures retain the legacy FD result/live fallback. Final
        // score changes require the same stable, complete FT confirmation.
        const decision = planFootballDataResult(match, update, now.getTime());
        if (decision.action !== 'apply') { ignored++; continue; }
        proposed++;
        if (dryRun) continue;
        const saved = await sql`
          UPDATE public.matches SET status = ${update.status}, home_score = ${update.homeScore},
            away_score = ${update.awayScore}, final_result_provider = 'football-data',
            final_result_verified_at = now(), source_updated_at = now(), updated_at = now(), version = version + 1
          WHERE id = ${match.id}::uuid AND api_id = ${update.apiId}
            AND source = 'football-data' AND espn_id IS NULL AND points_distributed = false
            AND status IS NOT DISTINCT FROM ${match.status}
            AND home_score IS NOT DISTINCT FROM ${match.home_score}
            AND away_score IS NOT DISTINCT FROM ${match.away_score}
          RETURNING id::text
        `;
        if (saved.length) applied++;
        else unchanged++;
        continue;
      }

      const decision = planFootballDataResult(match, update, now.getTime());
      if (decision.action === 'review') {
        reviewCases++;
        if (!dryRun) {
          await sql`
            INSERT INTO public.match_result_verification_cases (
              match_id, provider, reason, canonical_status,
              canonical_home_score, canonical_away_score, provider_status,
              provider_home_score, provider_away_score
            ) VALUES (
              ${match.id}::uuid, 'football-data', ${decision.reason}, ${String(match.status || '')},
              ${match.home_score}, ${match.away_score}, ${update.providerStatus},
              ${update.homeScore}, ${update.awayScore}
            )
            ON CONFLICT (match_id, provider, reason, provider_home_score, provider_away_score)
              WHERE resolution_status = 'open'
            DO UPDATE SET last_observed_at = now(), observation_count =
              public.match_result_verification_cases.observation_count + 1
          `;
        }
        continue;
      }
      if (decision.action !== 'apply') { ignored++; continue; }
      proposed++;
      if (dryRun) continue;
      const saved = await sql`
        UPDATE public.matches SET status = ${update.status},
          home_score = ${update.homeScore}, away_score = ${update.awayScore},
          source_updated_at = now(), updated_at = now(), version = version + 1
        WHERE id = ${match.id}::uuid AND api_id = ${update.apiId}
          AND source = 'football-data' AND points_distributed = false
          AND status IS NOT DISTINCT FROM ${match.status}
          AND home_score IS NOT DISTINCT FROM ${match.home_score}
          AND away_score IS NOT DISTINCT FROM ${match.away_score}
          AND espn_id IS NOT DISTINCT FROM ${match.espn_id}
        RETURNING id::text
      `;
      if (saved.length) applied++;
      else unchanged++;
    }

    return Response.json({ ok: true, database: 'factsport_v2', role: 'factsport_v2_espn_writer',
      provider: 'football-data.org', dryRun, resultWindow: window, providerRows: providerPayload.matches.length,
      eligibleResults: results.length, canonicalMatches: matches.length,
      proposedUpdates: proposed, updatesApplied: dryRun ? 0 : applied,
      unchangedOrRaced: unchanged, ignored, reviewCases, finalCandidatesAwaitingConfirmation,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    return Response.json({ ok: false, error: 'football_data_result_sync_failed',
      sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    if (sql) {
      try { await sql.end(); } catch { /* retain sanitized handler response */ }
    }
  }
}

function database(env) {
  if (!env.FACTSPORT_HYPERDRIVE?.connectionString) throw new Error('hyperdrive_missing');
  return postgres(env.FACTSPORT_HYPERDRIVE.connectionString, {
    max: 1, fetch_types: false, prepare: true, connect_timeout: 10, idle_timeout: 5,
  });
}

async function handleRequest(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'POST' ||
        !['/__internal/espn-live-sync', '/__internal/football-data-result-sync'].includes(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }
    const auth = request.headers.get('Authorization') || '';
    const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const expectedTokens = url.pathname === '/__internal/football-data-result-sync'
      ? [env.FACTSPORT_ESPN_RESULT_SYNC_TOKEN]
      : [env.FACTSPORT_ESPN_SYNC_TOKEN];
    let authorized = false;
    for (const expected of expectedTokens) {
      if (await tokenValid(expected || '', provided)) authorized = true;
    }
    if (!authorized) {
      return new Response('Not found', { status: 404 });
    }
    if (url.pathname === '/__internal/football-data-result-sync') {
      return handleFootballDataResultSync(request, env);
    }
    let body = {};
    try { body = await request.json(); } catch {
      return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')) {
      return Response.json({ ok: false, error: 'invalid_request' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    let sql;
    try {
      sql = database(env);
      const [identity] = await sql`SELECT current_database() AS database, current_user AS role`;
      if (identity.database !== 'factsport_v2' || identity.role !== 'factsport_v2_espn_writer') {
        return Response.json({ ok: false, error: 'unexpected_database_identity' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
      // The existing score writer remains operational before the additive grant.
      const [metadataGrant]=await sql`SELECT bool_and(has_column_privilege(current_user,'public.matches',c,'UPDATE')) AS ready FROM unnest(ARRAY['lineups','referees','venue','season']::text[]) AS c`;
      const metadataReady=metadataGrant?.ready===true;
      const fixtures = await sql`
        SELECT id::text, espn_id, source, league, home_team, away_team,
          match_date, home_score, away_score, status, points_distributed,
          match_events, stats, final_result_provider, lineups, referees, venue, season
        FROM public.matches
        WHERE league IN ${sql(Object.keys(COMPETITIONS))}
          AND match_date >= now() - interval '1 day'
          AND match_date < now() + interval '3 days'
          AND status IN ('SCHEDULED', 'TBD', 'PRE', 'PRE_MATCH', 'TIMED', 'LIVE', 'HT', '1H', '2H', 'ET', 'P', 'FT', 'FINISHED', 'AET', 'PEN')
          AND points_distributed = false
        ORDER BY match_date ASC
        LIMIT 1000
      `;
      const grouped = new Map();
      for (const fixture of fixtures) {
        const day = dayKey(fixture.match_date);
        if (!day) continue;
        const key = fixture.league + '|' + day;
        if (!grouped.has(key)) grouped.set(key, { league: fixture.league, day, fixtures: [] });
        grouped.get(key).fixtures.push(fixture);
      }
      const groups = [...grouped.values()];
      const fetched = await mapLimit(groups, 3, async group => {
        try { return { group, rawEvents: await fetchScoreboard(group), error: null }; }
        catch (error) { return { group, rawEvents: [], error: error instanceof Error ? error.message : 'espn_fetch_failed' }; }
      });
      const providerErrors = fetched.filter(item => item.error).map(item => ({ league: item.group.league, date: item.group.day, error: item.error }));
      const dryRun = env.FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED !== '1' || body.dryRun !== false;
      let proposedLinks = 0, linksApplied = 0, rowsUpdated = 0, scoreUpdates = 0, detailUpdates = 0;
      const linkCandidates = [];
      let proposedStatusUpdates = 0, proposedScoreUpdates = 0, proposedDetailUpdates = 0, reviewCount = 0, ignoredCount = 0;
      let statusUpdates = 0, proposedMetadataUpdates=0, metadataUpdates=0;
      for (const result of fetched) {
        if (result.error) continue;
        const { group, rawEvents } = result;
        const plan = planEspnFixtureLinks(group.fixtures, rawEvents, group.league);
        const eventsById = new Map(plan.events.map(event => [event.espn_id, event]));
        const linkedFixtures = new Map(group.fixtures.filter(f => f.espn_id).map(f => [String(f.espn_id), f]));
        proposedLinks += plan.links.length;
        for (const proposal of plan.links) {
          const fixtureKickoff = new Date(proposal.fixture.match_date);
          const eventKickoff = new Date(proposal.event.kickoff_ms);
          linkCandidates.push({
            fixtureId: String(proposal.fixture.id),
            espnId: proposal.event.espn_id,
            league: proposal.event.league,
            homeTeam: proposal.event.home_team,
            awayTeam: proposal.event.away_team,
            fixtureStatus: proposal.fixture.status || null,
            fixtureHomeScore: proposal.fixture.home_score,
            fixtureAwayScore: proposal.fixture.away_score,
            fixtureKickoff: Number.isFinite(fixtureKickoff.getTime()) ? fixtureKickoff.toISOString() : null,
            espnKickoff: Number.isFinite(eventKickoff.getTime()) ? eventKickoff.toISOString() : null,
            kickoffDeltaMinutes: Number.isFinite(fixtureKickoff.getTime()) && Number.isFinite(eventKickoff.getTime())
              ? Math.round(Math.abs(fixtureKickoff.getTime() - eventKickoff.getTime()) / 60000) : null,
          });
          const alreadyUsed = await sql`
            SELECT id::text FROM public.matches
            WHERE espn_id = ${proposal.event.espn_id} AND id <> ${proposal.fixture.id}
            LIMIT 1
          `;
          if (alreadyUsed.length) { reviewCount++; continue; }
          if (dryRun) continue;
          const changed = await sql`
            UPDATE public.matches SET espn_id = ${proposal.event.espn_id}, updated_at = now()
            WHERE id = ${proposal.fixture.id} AND espn_id IS NULL
              AND source = 'football-data' AND points_distributed = false
              AND status = ${proposal.fixture.status}
              AND home_team = ${proposal.fixture.home_team} AND away_team = ${proposal.fixture.away_team}
              AND match_date = ${fixtureKickoff.toISOString()}::timestamptz
              AND home_score IS NOT DISTINCT FROM ${proposal.fixture.home_score ?? null}
              AND away_score IS NOT DISTINCT FROM ${proposal.fixture.away_score ?? null}
              AND final_result_provider IS NOT DISTINCT FROM ${proposal.fixture.final_result_provider ?? null}
            RETURNING id::text
          `;
          if (changed.length === 1) {
            linksApplied++;
            linkedFixtures.set(proposal.event.espn_id, { ...proposal.fixture, espn_id: proposal.event.espn_id });
          }
        }
        for (const [espnId, match] of linkedFixtures) {
          const event = eventsById.get(espnId);
          if (!event) continue;
          if (!linkedEspnIdentityMatches(match,event)) { reviewCount++; continue; }
          const decision = decideEspnLiveUpdate(match, event);
          if (decision.action === 'review') {
            reviewCount++;
            // Verification must describe the actual stored score. A differing
            // scoreboard may be corroborated by a summary matching that score,
            // but never certify a different stored result.
            if (FINAL.has(String(event.status || '').toUpperCase())) {
              const summary = await fetchSummary(espnId);
              if (summary && FINAL.has(String(summary.status || '').toUpperCase()) &&
                  Number.isSafeInteger(summary.home_score) && Number.isSafeInteger(summary.away_score) &&
                  summary.home_score === match.home_score && summary.away_score === match.away_score &&
                  match.final_result_provider !== 'football-data' && !dryRun) {
                const verified = await sql`
                  UPDATE public.matches SET final_result_provider = 'espn', final_result_verified_at = now()
                  WHERE id = ${match.id} AND espn_id = ${espnId}
                    AND upper(status) IN ('FT','FINISHED','AET','PEN','AWARDED')
                    AND home_score = ${summary.home_score} AND away_score = ${summary.away_score}
                    AND final_result_provider IS DISTINCT FROM 'football-data'
                  RETURNING id::text
                `;
                if (verified.length) rowsUpdated += verified.length;
              }
            }
            continue;
          }
          const changes = decision.action === 'apply' ? { ...decision.changes } : {};
          if (decision.action === 'ignore' && decision.reason !== 'already-in-sync') ignoredCount++;
          let summary = null;
          if (['LIVE', 'HT', 'FT'].includes(event.status) || FINAL.has(event.status)) summary = await fetchSummary(espnId);
          if (summary && FINAL.has(String(summary.status || '').toUpperCase()) &&
              FINAL.has(String(changes.status ?? match.status).toUpperCase()) &&
              Number.isSafeInteger(summary.home_score) && Number.isSafeInteger(summary.away_score) &&
              summary.home_score === (changes.home_score ?? match.home_score) &&
              summary.away_score === (changes.away_score ?? match.away_score) &&
              match.final_result_provider !== 'football-data') {
            changes.final_result_provider = 'espn';
            changes.final_result_verified_at = new Date().toISOString();
          }
          if (summary && ['LIVE', 'HT'].includes(summary.status)) {
            if (!FINAL.has(String(match.status || '').toUpperCase())) {
              if (Number.isSafeInteger(summary.home_score) && Number.isSafeInteger(summary.away_score)) {
                if (summary.home_score !== match.home_score) changes.home_score = summary.home_score;
                if (summary.away_score !== match.away_score) changes.away_score = summary.away_score;
              }
              if (LIVE.has(String(summary.status).toUpperCase()) &&
                  String(summary.status).toUpperCase() !== String(match.status || '').toUpperCase()) {
                changes.status = summary.status;
              }
            }
          }
          const mergedStats = summary ? mergeMatchStats(match.stats, summary.stats) : match.stats;
          const detailsChanged = summary && (
            canonicalJson(summary.match_events || []) !== canonicalJson(match.match_events || []) ||
            canonicalJson(mergedStats || {}) !== canonicalJson(match.stats || {})
          );
          if (detailsChanged) {
            changes.match_events = summary.match_events || [];
            changes.stats = mergedStats || {};
          }
          const metadata=summary?mergeMatchMetadata(match,summary):{};
          const metadataChanged=Object.entries(metadata).some(([key,value])=>canonicalJson(value)!==canonicalJson(match[key]));
          if(metadataChanged)proposedMetadataUpdates++;
          if (!Object.keys(changes).length && !metadataChanged) continue;
          const hasStatusChange = changes.status !== undefined;
          const hasScoreValueChange = changes.home_score !== undefined || changes.away_score !== undefined;
          proposedStatusUpdates += Number(hasStatusChange);
          proposedScoreUpdates += Number(hasScoreValueChange);
          proposedDetailUpdates += Number(Boolean(detailsChanged));
          if (!dryRun && Object.keys(changes).length) {
            const saved = await sql`
              UPDATE public.matches SET
                status = COALESCE(${changes.status ?? null}, status),
                home_score = COALESCE(${changes.home_score ?? null}, home_score),
                away_score = COALESCE(${changes.away_score ?? null}, away_score),
                match_events = COALESCE(${changes.match_events ? sql.json(changes.match_events) : null}, match_events),
                stats = COALESCE(${changes.stats ? sql.json(changes.stats) : null}, stats),
                final_result_provider = COALESCE(${changes.final_result_provider ?? null}, final_result_provider),
                final_result_verified_at = COALESCE(${changes.final_result_verified_at ?? null}, final_result_verified_at),
                source_updated_at = now(), updated_at = now(), version = version + 1
              WHERE id = ${match.id} AND espn_id = ${espnId} AND points_distributed = false
                AND final_result_provider IS NOT DISTINCT FROM ${match.final_result_provider ?? null}
                AND status IS NOT DISTINCT FROM ${match.status}
                AND home_score IS NOT DISTINCT FROM ${match.home_score ?? null}
                AND away_score IS NOT DISTINCT FROM ${match.away_score ?? null}
              RETURNING id::text
            `;
            if (saved.length) {
              rowsUpdated += saved.length;
              statusUpdates += Number(hasStatusChange);
              scoreUpdates += Number(hasScoreValueChange);
              detailUpdates += Number(Boolean(detailsChanged));
            }
          }
          // Metadata never changes scores, status or settlement. Preserve any
          // concurrent metadata update with compare-and-set on the read snapshot.
          if (!dryRun && metadataReady && metadataChanged) {
            const saved=await sql`UPDATE public.matches SET
              lineups=COALESCE(${metadata.lineups?sql.json(metadata.lineups):null},lineups),
              referees=COALESCE(${metadata.referees?sql.json(metadata.referees):null},referees),
              venue=COALESCE(${metadata.venue??null},venue), season=COALESCE(${metadata.season??null},season),
              updated_at=now(), version=version+1
              WHERE id=${match.id} AND espn_id=${espnId} AND points_distributed=false
                AND home_team=${match.home_team} AND away_team=${match.away_team}
                AND lineups IS NOT DISTINCT FROM ${sql.json(match.lineups??{})}
                AND referees IS NOT DISTINCT FROM ${sql.json(match.referees??[])}
                AND venue IS NOT DISTINCT FROM ${match.venue??null}
                AND season IS NOT DISTINCT FROM ${match.season??null}
              RETURNING id::text`;
            metadataUpdates+=saved.length;
          }
        }
      }
      return Response.json({ ok: providerErrors.length === 0,
        dryRun, writesPerformed: dryRun ? 0 : linksApplied + rowsUpdated + metadataUpdates,
        database: 'factsport_v2', role: 'factsport_v2_espn_writer',
        competitionsChecked: groups.length, fixturesScanned: fixtures.length,
        proposedLinks, linksApplied, scoreUpdates, detailUpdates,
        linkCandidates,
        proposedStatusUpdates, proposedScoreUpdates, proposedDetailUpdates, statusUpdates, reviewCount, ignoredCount,
        metadataReady, proposedMetadataUpdates, metadataUpdates,
        providerErrors }, { status: providerErrors.length ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      return Response.json({ ok: false, error: 'espn_live_sync_failed',
        sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      // A close error must not replace the sanitized handler response with a
      // Cloudflare 1101 runtime exception.
      if (sql) {
        try { await sql.end(); } catch { /* retain the handler result */ }
      }
    }
}

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : 'UnknownError';
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      console.error('Factsport ESPN handler escaped guarded path', name,
        /^[A-Z0-9]{5}$/.test(code) ? code : 'no_sqlstate');
      return Response.json({ ok: false, error: 'espn_live_sync_unhandled' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
