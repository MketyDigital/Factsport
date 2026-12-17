/**
 * Factsport V2 competition snapshots. Staging worker only.
 * Reads Free-tier football-data.org standings and writes snapshots through
 * a separate least-privilege competition LOGIN role. Never writes match scores.
 */
import postgres from 'postgres';
import {
  FACTSPORT_COMPETITIONS,
  normalizeEspnStandings,
  normalizeFootballDataStandings,
} from '../lib/ingestion/factsport-competition.mjs';

const COMPETITIONS = Object.keys(FACTSPORT_COMPETITIONS);
const STANDINGS_COMPETITIONS = new Set([
  'PPL', 'PL', 'DED', 'ELC', 'PD', 'BL1', 'SA', 'FL1', 'BSA', 'CL',
]);
const ESPN_COMPETITIONS = Object.freeze({
  PPL: 'por.1', PL: 'eng.1', DED: 'ned.1', ELC: 'eng.2',
  PD: 'esp.1', BL1: 'ger.1', SA: 'ita.1', FL1: 'fra.1',
  BSA: 'bra.1', CL: 'uefa.champions',
});
const CRON = '0 4,16 * * *';
const PROVIDER_REQUEST_SPACING_MS = 8000;
// Request-local pacing: never reuse timers or I/O state across Worker requests.

async function tokenMatches(expected, provided) {
  if (!expected || !provided || expected.length > 4096 || provided.length > 4096) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
  ]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left[i] ^ right[i];
  return mismatch === 0;
}

async function tokenMatchesAny(expectedTokens, provided) {
  const candidates = expectedTokens.filter(value => typeof value === 'string' && value.length > 0);
  const results = await Promise.all(candidates.map(value => tokenMatches(value, provided)));
  return results.some(Boolean);
}

function database(env) {
  const connectionString = env.FACTSPORT_HYPERDRIVE?.connectionString;
  if (!connectionString) throw new Error('Missing Hyperdrive');
  return postgres(connectionString, {
    max: 1, fetch_types: false, prepare: true, connect_timeout: 10, idle_timeout: 5,
  });
}

async function verifyWriter(sql) {
  const [identity] = await sql`
    SELECT current_database() = 'factsport_v2' AS correct_database,
      current_user = 'factsport_v2_competition_app' AS correct_role,
      pg_has_role(current_user, 'factsport_v2_competition_writer', 'USAGE') AS has_writer_capability,
      to_regclass('public.competition_standings_current_snapshot_idx') IS NOT NULL
        AS standings_snapshot_index_ready,
      to_regclass('public.competition_one_current_season_idx') IS NULL
        AS standings_multirow_index_ready,
      has_table_privilege(current_user, 'public.competition_standings', 'INSERT,UPDATE') AS can_write_standings,
      has_table_privilege(current_user, 'public.matches', 'UPDATE') AS can_update_matches,
      has_table_privilege(current_user, 'public.matches', 'DELETE') AS can_delete_matches,
      (SELECT rolinherit FROM pg_roles WHERE rolname = current_user) AS inherits_roles,
      (SELECT rolconnlimit FROM pg_roles WHERE rolname = current_user) AS connection_limit
  `;
  return identity?.correct_database === true &&
    identity.correct_role === true && identity.has_writer_capability === true &&
    identity.standings_snapshot_index_ready === true &&
    identity.standings_multirow_index_ready === true &&
    identity.can_write_standings === true &&
    identity.can_update_matches === false && identity.can_delete_matches === false &&
    identity.inherits_roles === true && Number(identity.connection_limit) === 3;
}

export function createProviderReader({fetchImpl=fetch, spacingMs=PROVIDER_REQUEST_SPACING_MS}={}) {
  let lastProviderRequestAt = 0;
  return async function providerJson(url, key = null) {
    const waitMs = Math.max(0, lastProviderRequestAt + spacingMs - Date.now());
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    lastProviderRequestAt = Date.now();
    const headers = { Accept: 'application/json' };
    if (key) headers['X-Auth-Token'] = key;
    // Compatibility date 2026-11-03 predates fetch_redirect_error support.
    // Manual mode plus explicit rejection never forwards a provider API key.
    let phase = 'fetch';
    try {
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15000), redirect: 'manual' });
      if (response.status >= 300 && response.status < 400) return { ok:false, status:response.status, reason:'redirect_rejected' };
      if (!response.ok) return { ok:false, status:response.status, reason:'upstream_http' };
      if (Number(response.headers.get('content-length') || 0) > 1250000) return { ok:false,status:502,reason:'body_too_large' };
      phase = 'body';
      const raw = await response.text();
      if (raw.length > 1250000) return { ok:false,status:502,reason:'body_too_large' };
      phase = 'json';
      const payload = JSON.parse(raw);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok:false,status:502,reason:'invalid_json_shape' };
      return { ok:true, payload };
    } catch (error) {
      const timedOut = ['AbortError','TimeoutError'].includes(error?.name);
      return { ok:false,status:timedOut?504:502,reason:timedOut?'timeout':phase==='json'?'invalid_json':phase==='body'?'body_read_failed':error?.name==='TypeError'?'fetch_type_error':'fetch_failed' };
    }
  };
}

async function saveStandings(tx, snapshot) {
    await tx`
      UPDATE public.competition_standings
      SET is_current = false, updated_at = now()
      WHERE league_code = ${snapshot.leagueCode} AND is_current = true
    `;
    for (const row of snapshot.rows) {
      await tx`
        INSERT INTO public.competition_standings (
          league_code, league_name, season, match_group, team_id, team_name,
          team_short_name, team_crest, position, played_games, won, draw, lost,
          goals_for, goals_against, goal_difference, points, form, is_current,
          source, source_updated_at, updated_at
        ) VALUES (
          ${row.league_code}, ${row.league_name}, ${row.season}, ${row.match_group},
          ${row.team_id}, ${row.team_name}, ${row.team_short_name}, ${row.team_crest},
          ${row.position}, ${row.played_games}, ${row.won}, ${row.draw}, ${row.lost},
          ${row.goals_for}, ${row.goals_against}, ${row.goal_difference}, ${row.points},
          ${row.form}, true, ${snapshot.source || row.source || 'football-data'}, now(), now()
        )
        ON CONFLICT (league_code, season, match_group, team_id) DO UPDATE SET
          league_name = excluded.league_name, team_name = excluded.team_name,
          team_short_name = excluded.team_short_name, team_crest = COALESCE(excluded.team_crest,public.competition_standings.team_crest),
          position = excluded.position, played_games = excluded.played_games,
          won = excluded.won, draw = excluded.draw, lost = excluded.lost,
          goals_for = excluded.goals_for, goals_against = excluded.goals_against,
          goal_difference = excluded.goal_difference, points = excluded.points,
          form = excluded.form, is_current = true, source = excluded.source,
          source_updated_at = now(), updated_at = now()
      `;
    }
  return snapshot.rows.length;
}

async function loadCompetition(env, code, providerJson) {
  const key = env.FACTSPORT_FOOTBALL_DATA_KEY;
  if (!key) throw new Error('Provider key missing');
  const root = `https://api.football-data.org/v4/competitions/${code}`;
  let standings = null;
  let standingsSource = null;
  const providerReceipts = {};
  if (STANDINGS_COMPETITIONS.has(code)) {
    const standingsResult = await providerJson(root + '/standings', key);
    if (standingsResult.ok) standings = normalizeFootballDataStandings(standingsResult.payload, code);
    providerReceipts.footballData = {status:standingsResult.ok?200:standingsResult.status,reason:standings?'validated':standingsResult.ok?'snapshot_rejected':standingsResult.reason};
    if (standings) {
      standingsSource = 'football-data';
    } else {
      const espnUrl = `https://site.api.espn.com/apis/v2/sports/soccer/${ESPN_COMPETITIONS[code]}/standings`;
      const espnResult = await providerJson(espnUrl);
      standings = espnResult.ok ? normalizeEspnStandings(espnResult.payload, code) : null;
      providerReceipts.espn = {status:espnResult.ok?200:espnResult.status,reason:standings?'validated':espnResult.ok?'snapshot_rejected':espnResult.reason};
      if (!standings) {
        return { snapshot: null, result: { competition: code,
          standings: 'football_data_' + (standingsResult.ok ? 'invalid' : 'provider_error_' + standingsResult.status) +
            '_and_espn_' + (espnResult.ok ? 'invalid' : 'provider_error_' + espnResult.status), providerReceipts, error: true } };
      }
      standingsSource = 'espn';
    }
    standings.source = standingsSource;
    for (const row of standings.rows) row.source = standingsSource;
  }

  return {
    snapshot: { code, standings },
    result: {
      competition: code,
      standings: standings ? 'ready' : 'not_supported',
      standingsSource,
      providerReceipts,
      standingsRows: standings?.rows.length || 0,
      scorers: 'not_requested_free_tier',
    },
  };
}

async function saveSnapshots(sql, snapshots) {
  return sql.begin(async tx => {
    const results = [];
    for (const { code, standings } of snapshots) {
      const standingRows = standings ? await saveStandings(tx, standings) : 0;
      results.push({
        competition: code,
        standings: standings ? 'updated' : 'not_supported',
        standingsSource: standings?.source || null,
        standingsRows: standingRows,
        scorers: 'not_requested_free_tier',
      });
    }
    return results;
  });
}

export default {
  async scheduled(controller, env) {
    if (controller.cron !== CRON) throw new Error('Unexpected competition sync schedule');
    const sql = database(env);
    try {
      if (!(await verifyWriter(sql))) throw new Error('Competition writer identity failed');
      const loaded = [];
      const providerJson = createProviderReader();
      for (const code of COMPETITIONS) loaded.push(await loadCompetition(env, code, providerJson));
      if (loaded.some(item => item.result.error)) throw new Error('Competition provider batch rejected before writes');
      const saved = await saveSnapshots(sql, loaded.map(item => item.snapshot));
      for (const result of saved) console.log('Factsport competition snapshot', JSON.stringify(result));
    } finally {
      try { await sql.end({timeout: 1}); } catch { /* preserve the job result */ }
    }
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/__internal/competition-sync' ||
        !['GET', 'POST'].includes(request.method) ||
        !(await tokenMatchesAny([
          env.FACTSPORT_COMPETITION_SYNC_TOKEN,
          env.FACTSPORT_COMPETITION_PREFLIGHT_TOKEN,
        ], (request.headers.get('Authorization') || '').replace(/^Bearer /, '')))) {
      return new Response('Not found', { status: 404 });
    }
    let sql;
    let phase = 'database';
    try {
      sql = database(env);
      if (!(await verifyWriter(sql))) {
        return Response.json({ ok: false, error: 'writer_identity_check_failed' },
          { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
      if (request.method === 'GET') {
        const [counts] = await sql`
          SELECT
            (SELECT count(*)::integer FROM public.public_competition_standings) AS standings_rows,
            (SELECT count(*)::integer FROM public.public_competition_player_stats) AS scorer_rows,
            (SELECT max(source_updated_at) FROM public.public_competition_standings) AS standings_updated_at,
            (SELECT max(source_updated_at) FROM public.public_competition_player_stats) AS scorers_updated_at
        `;
        return Response.json({
          ok: true, database: 'factsport_v2', writerRoleVerified: true,
          standingsRows: Number(counts.standings_rows),
          scorerRows: Number(counts.scorer_rows),
          standingsUpdatedAt: counts.standings_updated_at,
          scorersUpdatedAt: counts.scorers_updated_at,
        }, { headers: { 'Cache-Control': 'no-store' } });
      }
      let body = {};
      try { body = await request.json(); } catch {
        return Response.json({ ok: false, error: 'invalid_json' }, { status: 400 });
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ok:false,error:'invalid_sync_request'},{status:400,headers:{'Cache-Control':'no-store'}});
      const competition = body.competition || 'all';
      const dryRun = body.dryRun === true;
      const selected = competition === 'all' ? COMPETITIONS :
        Object.hasOwn(FACTSPORT_COMPETITIONS, competition) ? [competition] : null;
      if (!selected || typeof body.dryRun !== 'boolean') {
        return Response.json({ ok: false, error: 'invalid_sync_request' }, { status: 400 });
      }
      phase = 'provider';
      const loaded = [];
      const providerJson = createProviderReader();
      for (const code of selected) loaded.push(await loadCompetition(env, code, providerJson));
      const valid = loaded.every(item => item.snapshot !== null && !item.result.error);
      if (!valid) {
        return Response.json({ ok: false, dryRun, competitions: loaded.map(item => item.result) },
          { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
      phase = 'snapshot_write';
      const results = dryRun
        ? loaded.map(item => item.result)
        : await saveSnapshots(sql, loaded.map(item => item.snapshot));
      return Response.json({ ok: true, dryRun, competitions: results },
        { status: 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      return Response.json({
        ok: false, error: 'competition_sync_failed', phase,
        sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      if (sql) { try { await sql.end({timeout: 1}); } catch { /* preserve the handler receipt */ } }
    }
  },
};
