/**
 * Protected ESPN-only scheduled-fixture importer. No Cron; Logic Apps is the
 * intended scheduler. Defaults to a read-only preview until the write gate is set.
 */
import postgres from 'postgres';
import { FACTSPORT_ESPN_CUP_COMPETITIONS } from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import { linkedCrestEvidence, verifiedCrest } from '../lib/ingestion/factsport-espn-crest-repair.mjs';
import { planEspnCupFixtureImports } from '../lib/ingestion/factsport-espn-cup-fixtures.mjs';

const DAYS_BEFORE = 3;
const DAYS_AFTER = 35;

async function tokenValid(expected, actual) {
  if (!expected || !actual || expected.length > 4096 || actual.length > 4096) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
    crypto.subtle.digest('SHA-256', enc.encode(actual)),
  ]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

function shiftDays(value, days) {
  const date = new Date(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function database(env) {
  if (!env.FACTSPORT_HYPERDRIVE?.connectionString) throw new Error('hyperdrive_missing');
  return postgres(env.FACTSPORT_HYPERDRIVE.connectionString, {
    max: 1, fetch_types: false, prepare: true, connect_timeout: 10, idle_timeout: 5,
  });
}

async function fetchScoreboard(code, year) {
  const url = new URL(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard`);
  url.searchParams.set('dates', String(year));
  url.searchParams.set('limit', '1000');
  const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) {
    const responseHint = (await response.text()).replace(/[\u0000-\u001f\u007f]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 180);
    const error = new Error('espn_http_' + response.status);
    error.responseHint = responseHint;
    throw error;
  }
  const payload = await response.json();
  if (!Array.isArray(payload.events) || payload.events.length > 1000) throw new Error('invalid_scoreboard_payload');
  return payload.events;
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

async function handle(request, env) {
  const url = new URL(request.url);
  if (request.method !== 'POST' || url.pathname !== '/__internal/espn-cup-fixtures') return new Response('Not found', { status: 404 });
  const auth = request.headers.get('Authorization') || '';
  if (!(await tokenValid(env.FACTSPORT_ESPN_CUP_SYNC_TOKEN || '', auth.startsWith('Bearer ') ? auth.slice(7) : ''))) {
    return new Response('Not found', { status: 404 });
  }
  let body = {};
  if (request.headers.get('Content-Length') !== '0') {
    try { body = await request.json(); } catch {
      return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  const now = new Date();
  const from = shiftDays(now, -DAYS_BEFORE), to = shiftDays(now, DAYS_AFTER);
  const availableYears = Array.from({ length: to.getUTCFullYear() - from.getUTCFullYear() + 1 },
    (_, index) => from.getUTCFullYear() + index);
  const requestedYear = body.calendarYear === undefined ? null : Number(body.calendarYear);
  if (requestedYear !== null && (!Number.isInteger(requestedYear) || !availableYears.includes(requestedYear))) {
    return Response.json({ ok: false, error: 'calendar_year_outside_import_window', availableYears },
      { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const years = requestedYear === null ? availableYears : [requestedYear];
  const diagnostic = body.diagnostic === true;
  const diagnosticStage = body.diagnosticStage;
  const logStage = (stage, values = {}) => {
    if (diagnostic) console.log('espn_cup_import_stage', JSON.stringify({ stage, ...values }));
  };
  logStage('request_validated', { competition: body.competition || 'all', years });
  const allCompetitionEntries = Object.entries(FACTSPORT_ESPN_CUP_COMPETITIONS);
  if (diagnosticStage === 'provider') {
    const selected = allCompetitionEntries.find(([league]) => league === body.competition);
    if (!selected || requestedYear === null) {
      return Response.json({ ok: false, error: 'diagnostic_provider_requires_competition_and_year' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    try {
      const events = await fetchScoreboard(selected[1], requestedYear);
      return Response.json({ ok: true, stage: 'provider', competition: selected[0], calendarYear: requestedYear, eventCount: events.length },
        { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      return Response.json({ ok: false, stage: 'provider', error: error instanceof Error ? error.message : 'espn_fetch_failed' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  const dryRun = env.FACTSPORT_ESPN_CUP_FIXTURES_WRITES_ENABLED !== '1' || body.dryRun !== false;
  let sql;
  try {
    logStage('database_connect_start');
    sql = database(env);
    const [identity] = await sql`
      SELECT current_database() AS database, current_user AS role,
        has_column_privilege(current_user,'public.matches','espn_id','INSERT') AS can_insert_espn_id,
        has_column_privilege(current_user,'public.matches','espn_id','UPDATE') AS can_update_espn_id,
        has_column_privilege(current_user,'public.matches','home_score','INSERT') AS can_insert_home_score,
        has_column_privilege(current_user,'public.matches','away_score','INSERT') AS can_insert_away_score,
        has_column_privilege(current_user,'public.matches','home_score','UPDATE') AS can_update_home_score,
        has_column_privilege(current_user,'public.matches','away_score','UPDATE') AS can_update_away_score,
        has_column_privilege(current_user,'public.matches','points_distributed','UPDATE') AS can_update_settlement,
        has_table_privilege(current_user,'public.matches','DELETE') AS can_delete_matches
    `;
    logStage('database_identity_complete', { database: identity.database, role: identity.role });
    if (diagnosticStage === 'database') {
      return Response.json({ ok: true, stage: 'database', database: identity.database, role: identity.role },
        { headers: { 'Cache-Control': 'no-store' } });
    }
    if (identity.database !== 'factsport_v2' || identity.role !== 'factsport_v2_schedule_writer') {
      return Response.json({ ok: false, error: 'unexpected_database_identity' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!dryRun && (!identity.can_insert_espn_id || identity.can_update_espn_id ||
        identity.can_insert_home_score || identity.can_insert_away_score ||
        identity.can_update_home_score || identity.can_update_away_score ||
        identity.can_update_settlement || identity.can_delete_matches)) {
      return Response.json({ ok: false, error: 'unsafe_espn_cup_writer_privileges' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const competitionEntries = body.competition === undefined
      ? allCompetitionEntries
      : allCompetitionEntries.filter(([league]) => league === body.competition);
    if (body.competition !== undefined && competitionEntries.length !== 1) {
      return Response.json({ ok: false, error: 'unknown_espn_cup_competition' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (diagnosticStage?.startsWith('fixtures-') || diagnosticStage === 'fixtures') {
      const league = competitionEntries[0][0];
      let fixtures;
      if (diagnosticStage === 'fixtures-table') {
        fixtures = await sql`SELECT id::text FROM public.matches LIMIT 1`;
      } else if (diagnosticStage === 'fixtures-league') {
        fixtures = await sql`SELECT id::text FROM public.matches WHERE league = ${league} LIMIT 1`;
      } else if (diagnosticStage === 'fixtures-window') {
        fixtures = await sql`
          SELECT id::text FROM public.matches
          WHERE league = ${league} AND match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
          ORDER BY match_date ASC LIMIT 1
        `;
      } else if (diagnosticStage === 'fixtures-status') {
        fixtures = await sql`
          SELECT id::text FROM public.matches
          WHERE league = ${league} AND match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
            AND status IN ('SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED')
            AND points_distributed = false
          ORDER BY match_date ASC LIMIT 1
        `;
      } else {
        fixtures = await sql`
          SELECT id::text, espn_id, source, league, home_team, away_team,
            match_date, status, points_distributed
          FROM public.matches
          WHERE league = ${league}
            AND match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
            AND status IN ('SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED')
            AND points_distributed = false
          ORDER BY match_date ASC
          LIMIT 1000
        `;
      }
      return Response.json({ ok: true, stage: diagnosticStage, competition: league, fixtureCount: fixtures.length },
        { headers: { 'Cache-Control': 'no-store' } });
    }
    const requests = competitionEntries.flatMap(([league, code]) => years.map(year => ({ league, code, year })));
    logStage('scoreboard_fetch_start', { requestCount: requests.length });
    const fetchedByYear = await mapLimit(requests, 6, async ({ league, code, year }) => {
      try { return { league, code, year, events: await fetchScoreboard(code, year), error: null }; }
      catch (error) {
        return { league, code, year, events: [], error: error instanceof Error ? error.message : 'espn_fetch_failed',
          responseHint: error && typeof error === 'object' && 'responseHint' in error ? error.responseHint : undefined };
      }
    });
    logStage('scoreboard_fetch_complete', {
      requestCount: requests.length,
      eventCount: fetchedByYear.reduce((total, result) => total + result.events.length, 0),
      errorCount: fetchedByYear.filter(result => result.error).length,
    });
    const providerErrors = fetchedByYear.filter(item => item.error)
      .map(({ league, code, year, error, responseHint }) => ({ league, code, year, error, responseHint }));
    const fetched = competitionEntries.map(([league, code]) => {
      const parts = fetchedByYear.filter(item => item.league === league);
      const unique = new Map();
      for (const item of parts) for (const event of item.events) unique.set(String(event.id), event);
      return { league, code, events: [...unique.values()], error: parts.some(item => item.error) };
    });
    let fixturesScanned = 0, plannedInserts = 0, insertsApplied = 0, crestRowsRepaired=0;
    const crestCache=new Map();
    let matchedExisting = 0, alreadyLinked = 0, ambiguous = 0, ignoredStatus = 0, ignoredFake = 0, ignoredOutsideWindow = 0;
    for (const result of fetched) {
      if (result.error) continue;
      const fixtures = await sql`
        SELECT id::text, espn_id, source, league, home_team, away_team,
          match_date, status, points_distributed, home_logo, away_logo
        FROM public.matches
        WHERE league = ${result.league}
          AND match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
          AND status IN ('SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED')
          AND points_distributed = false
        ORDER BY match_date ASC
        LIMIT 1000
      `;
      logStage('fixtures_query_complete', { competition: result.league, fixtureCount: fixtures.length });
      fixturesScanned += fixtures.length;
      const plan = planEspnCupFixtureImports(fixtures, result.events, result.league, from.getTime(), to.getTime());
      logStage('fixtures_planned', { competition: result.league, eventCount: result.events.length, insertCount: plan.imports.length });
      matchedExisting += plan.matchedExistingCount;
      alreadyLinked += plan.alreadyLinkedCount;
      ambiguous += plan.ambiguousCount;
      ignoredStatus += plan.ignoredStatus;
      ignoredFake += plan.ignoredFake;
      ignoredOutsideWindow += plan.ignoredOutsideWindow;
      plannedInserts += plan.imports.length;
      if (!dryRun) {
        // Metadata-only recovery for already linked scheduled rows, plus
        // verified crest enrichment of newly imported fixtures.
        const providerEvents=new Map();
        for(const event of result.events){
          const key=String(event.id);
          providerEvents.set(key,providerEvents.has(key)?null:event);
        }
        const missing=rows=>rows.filter(f=>!f.home_logo||!f.away_logo);
        const repairs=[];
        for(const f of missing(fixtures).filter(f=>f.espn_id).slice(0,100)){
          const evidence=linkedCrestEvidence(f,providerEvents.get(String(f.espn_id)));
          if(!evidence)continue;
          const home=f.home_logo?null:await verifiedCrest(evidence.home,crestCache);
          const away=f.away_logo?null:await verifiedCrest(evidence.away,crestCache);
          if(home||away)repairs.push({f,home,away});
        }
        for(const f of missing(plan.imports)){
          const evidence=linkedCrestEvidence(f,providerEvents.get(String(f.espn_id)));
          if(!evidence)continue;
          if(!f.home_logo)f.home_logo=await verifiedCrest(evidence.home,crestCache);
          if(!f.away_logo)f.away_logo=await verifiedCrest(evidence.away,crestCache);
        }
        insertsApplied += await sql.begin(async tx => {
          let count = 0;
          for(const {f,home,away} of repairs){
            const updated=await tx`UPDATE public.matches SET
              home_logo=coalesce(nullif(btrim(home_logo),''),${home}),
              away_logo=coalesce(nullif(btrim(away_logo),''),${away})
              WHERE id=${f.id}::uuid AND espn_id=${f.espn_id} AND league=${f.league}
                AND home_team=${f.home_team} AND away_team=${f.away_team} AND match_date=${f.match_date}::timestamptz
                AND ((nullif(btrim(home_logo),'') IS NULL AND ${home}::text IS NOT NULL)
                  OR (nullif(btrim(away_logo),'') IS NULL AND ${away}::text IS NOT NULL)) RETURNING id`;
            crestRowsRepaired+=updated.length;
          }
          for (const fixture of plan.imports) {
            const inserted = await tx`
              INSERT INTO public.matches (
                api_id, espn_id, league, home_team, away_team, match_date,
                status, home_logo, away_logo, source, source_updated_at
              ) VALUES (
                NULL, ${fixture.espn_id}, ${fixture.league}, ${fixture.home_team},
                ${fixture.away_team}, ${fixture.match_date}, ${fixture.status},
                ${fixture.home_logo}, ${fixture.away_logo}, 'espn', now()
              ) ON CONFLICT (espn_id) DO NOTHING
              RETURNING id::text
            `;
            count += inserted.length;
          }
          return count;
        });
      }
    }
    return Response.json({
      ok: providerErrors.length === 0, dryRun, writesPerformed: dryRun ? 0 : insertsApplied+crestRowsRepaired, crestRowsRepaired,
      database: 'factsport_v2', role: 'factsport_v2_schedule_writer',
      dateFrom: from.toISOString(), dateTo: to.toISOString(), calendarYearsChecked: years,
      competitionsChecked: competitionEntries.length,
      fixturesScanned, plannedInserts, insertsApplied, matchedExisting, alreadyLinked, ambiguous,
      ignoredStatus, ignoredFake, ignoredOutsideWindow, providerErrors,
    }, { status: providerErrors.length ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    return Response.json({ ok: false, error: 'espn_cup_fixture_sync_failed',
      sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    if (sql) { try { await sql.end(); } catch { /* preserve the sanitized response */ } }
  }
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : 'UnknownError';
      console.error('Factsport ESPN cup fixture handler escaped guarded path', name);
      return Response.json({ ok: false, error: 'espn_cup_fixture_sync_unhandled' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
