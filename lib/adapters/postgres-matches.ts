/**
 * Server-only PostgreSQL reader for the Factsport v2 public matches API.
 * Every operation uses a request-scoped client; fixture sync and live ESPN
 * arbitration are not switched by this adapter.
 */
import 'server-only';
import { hydrateMatchCrests } from './postgres-match-crests';
import { withFactsportPostgres } from '@/lib/adapters/postgres-client';
import { historicalTeamNameVariants, sameTeamIdentity } from '@/lib/ingestion/factsport-team-identity.mjs';
import { buildVerifiedHeadToHead } from '@/lib/media/verified-h2h.mjs';
import { mergeVerifiedMeetingRows } from '@/lib/media/espn-editorial-supplement.mjs';
import { getTeamSearchVariations } from '@/app/lib/teamAliases';

const MATCH_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function teamPatterns(teamName: string) {
  if (!teamName || teamName.length > 100) throw new Error('Invalid team filter');
  const patterns = Array.from(new Set(getTeamSearchVariations(teamName)
    .map(value => value.replace(/[%_\\\\]/g, '').trim().toLowerCase())
    .filter(Boolean).map(value => `%${value}%`)));
  if (!patterns.length) throw new Error('Invalid team filter');
  return patterns;
}

export async function listPostgresMatchesWindow(input: {
  from: string; to: string; teamFilter?: string | null;
}) {
  const from = new Date(input.from), to = new Date(input.to);
  if (!Number.isFinite(from.valueOf()) || !Number.isFinite(to.valueOf()) || from >= to) {
    throw new Error('Invalid match window');
  }
  const patterns = input.teamFilter ? teamPatterns(input.teamFilter) : null;
  return withFactsportPostgres(async sql => {
    if (patterns) {
      const [firstPattern, ...otherPatterns] = patterns;
      const teamPredicate = otherPatterns.reduce(
        (predicate, pattern) => sql`${predicate} OR (home_team ILIKE ${pattern} OR away_team ILIKE ${pattern})`,
        sql`(home_team ILIKE ${firstPattern} OR away_team ILIKE ${firstPattern})`,
      );
      return hydrateMatchCrests(sql, await sql`
        SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
               match_date, status, home_logo, away_logo, venue, stage, match_group,
               match_events, stats, lineups, h2h, referees, predictor, source,
               source_updated_at, version, created_at, updated_at
        FROM public.matches
        WHERE match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
          AND (${teamPredicate})
        ORDER BY match_date ASC, id ASC LIMIT 100
      `);
    }
    return hydrateMatchCrests(sql, await sql`
      SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
             match_date, status, home_logo, away_logo, venue, stage, match_group,
             match_events, stats, lineups, h2h, referees, predictor, source,
             source_updated_at, version, created_at, updated_at
      FROM public.matches
      WHERE match_date >= ${from.toISOString()} AND match_date <= ${to.toISOString()}
      ORDER BY match_date ASC, id ASC LIMIT 1500
    `);
  });
}

export async function getPostgresTeamForm(teamName: string) {
  if (!teamName || teamName.length > 100) throw new Error('Invalid team filter');
  const canonicalTeamName = teamName.trim();
  const variations = getTeamSearchVariations(canonicalTeamName).map(value => value.toLowerCase());
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT home_team, away_team, home_score, away_score
      FROM public.matches
      WHERE status IN ('FT','FINISHED','AET','PEN','AWARDED','ABD')
        AND match_date >= now() - interval '2 years' AND match_date < now()
        AND (home_team = ${canonicalTeamName}
          OR away_team = ${canonicalTeamName})
      ORDER BY match_date DESC LIMIT 30
    `;
    const form: string[] = [];
    for (const match of rows) {
      const home = String(match.home_team || '').toLowerCase();
      const away = String(match.away_team || '').toLowerCase();
      const isHome = variations.some(value => home.includes(value) || value.includes(home));
      const isAway = variations.some(value => away.includes(value) || value.includes(away));
      if (!isHome && !isAway) continue;
      if (match.home_score === null || match.away_score === null) continue;
      if (match.home_score === match.away_score) form.push('D');
      else if (isHome) form.push(match.home_score > match.away_score ? 'W' : 'L');
      else form.push(match.away_score > match.home_score ? 'W' : 'L');
      if (form.length === 5) break;
    }
    return form.reverse();
  });
}

export async function listPostgresMatches(input: {
  league: string;
  cursor: string;
  cursorId?: string | null;
  type: 'results' | 'fixtures';
}) {
  if (!input.league || input.league.length > 100) throw new Error('Invalid league');
  if (input.type !== 'results' && input.type !== 'fixtures') throw new Error('Invalid match type');
  const date = new Date(input.cursor);
  if (!Number.isFinite(date.valueOf())) throw new Error('Invalid cursor');
  if (input.cursorId && !MATCH_UUID_PATTERN.test(input.cursorId)) throw new Error('Invalid cursor id');
  const cursor = date.toISOString();

  return withFactsportPostgres(async sql => {
    if (input.type === 'results') {
      if (input.cursorId) return hydrateMatchCrests(sql, await sql`
        SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
               match_date, status, home_logo, away_logo, venue, stage, match_group,
               match_events, stats, lineups, h2h, referees, predictor, source,
               source_updated_at, version, created_at, updated_at
        FROM public.matches WHERE league = ${input.league}
          AND status IN ('FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD')
          AND (match_date, id) < (${cursor}::timestamptz, ${input.cursorId}::uuid)
        ORDER BY match_date DESC, id DESC LIMIT 15
      `);
      return hydrateMatchCrests(sql, await sql`
        SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
               match_date, status, home_logo, away_logo, venue, stage, match_group,
               match_events, stats, lineups, h2h, referees, predictor, source,
               source_updated_at, version, created_at, updated_at
        FROM public.matches
        WHERE league = ${input.league}
          AND status IN ('FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD')
          AND match_date < ${cursor}::timestamptz
        ORDER BY match_date DESC, id DESC LIMIT 15
      `);
    }
    if (input.cursorId) return hydrateMatchCrests(sql, await sql`
      SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
             match_date, status, home_logo, away_logo, venue, stage, match_group,
             match_events, stats, lineups, h2h, referees, predictor, source,
             source_updated_at, version, created_at, updated_at
      FROM public.matches WHERE league = ${input.league}
        AND status NOT IN ('FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD')
        AND (match_date, id) > (${cursor}::timestamptz, ${input.cursorId}::uuid)
      ORDER BY match_date ASC, id ASC LIMIT 15
    `);
    return hydrateMatchCrests(sql, await sql`
      SELECT id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
             match_date, status, home_logo, away_logo, venue, stage, match_group,
             match_events, stats, lineups, h2h, referees, predictor, source,
             source_updated_at, version, created_at, updated_at
      FROM public.matches
      WHERE league = ${input.league}
        AND status NOT IN ('FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD')
        AND match_date > ${cursor}::timestamptz
      ORDER BY match_date ASC, id ASC LIMIT 15
    `);
  });
}

export async function listPostgresLeagueResults(league: string, season: string, limit = 1500) {
  if (!league || league.length > 100) throw new Error('Invalid league');
  if (!season || season.length > 32) throw new Error('Invalid season');
  if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new Error('Invalid result limit');
  return withFactsportPostgres(sql => sql`
    SELECT home_team, away_team, home_score, away_score, status, match_date
    FROM public.matches
    WHERE league = ${league}
      AND season = ${season}
      AND status IN ('FT', 'FINISHED', 'AET', 'PEN', 'AWARDED')
      AND home_score IS NOT NULL AND away_score IS NOT NULL
    ORDER BY match_date DESC, id DESC
    LIMIT ${limit}
  `);
}

/** Recorded editions are queried independently of the bounded fixture list. */
export async function listPostgresLeagueEditions(league: string) {
  if (!league || league.length > 100) throw new Error('Invalid league');
  return withFactsportPostgres(sql => sql`
    SELECT CASE WHEN season ~ '^(19|20|21)[0-9]{2}$' THEN season ELSE 'unknown' END AS edition,
           count(*)::int AS match_count
    FROM public.matches WHERE league = ${league}
    GROUP BY 1
    ORDER BY (CASE WHEN season ~ '^(19|20|21)[0-9]{2}$' THEN season ELSE 'unknown' END = 'unknown'), 1 DESC
  `);
}

export async function listPostgresLeagueMatches(league: string, limit = 500, edition?: string) {
  if (!league || league.length > 100) throw new Error('Invalid league');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Invalid league match limit');
  if (edition !== undefined && edition !== 'unknown' && !/^(19|20|21)[0-9]{2}$/.test(edition)) throw new Error('Invalid edition');
  return withFactsportPostgres(async sql => hydrateMatchCrests(sql, await sql`
    SELECT id, api_id, espn_id, home_team, away_team, home_score, away_score,
           match_date, status, home_logo, away_logo, stage, match_group, venue,
           league, season, final_result_provider, final_result_verified_at
    FROM public.matches
    WHERE league = ${league}
      AND CASE WHEN season ~ '^(19|20|21)[0-9]{2}$' THEN season ELSE 'unknown' END =
        COALESCE(${edition ?? null}::text,
          (SELECT max(season) FROM public.matches WHERE league = ${league} AND season ~ '^(19|20|21)[0-9]{2}$'),
          'unknown')
    ORDER BY match_date ASC, id ASC
    LIMIT ${limit}
  `));
}


/**
 * Resolve either the canonical V2 match UUID or an imported legacy Supabase
 * UUID alias. The returned id is always the canonical V2 matches.id value.
 * Requires migrations 0008 and 0017; do not enable the match-detail route flag
 * before both migrations and their reader grants are present in the target database.
 */
export async function getPostgresMatchById(matchId: string) {
  if (!MATCH_UUID_PATTERN.test(matchId)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT m.id, m.api_id, m.espn_id, m.league, m.home_team, m.away_team,
             m.home_score, m.away_score, m.match_date, m.status, m.home_logo, m.away_logo,
             m.venue, m.stage, m.match_group, m.match_events, m.stats, m.lineups,
             m.h2h, m.referees, m.predictor, m.source, m.source_updated_at, m.display_clock,
             m.provider_widget_id, m.final_result_provider, m.final_result_verified_at,
             mp.pin_text AS chat_pin_text, mp.pin_link AS chat_pin_link
      FROM public.matches m
      LEFT JOIN public.public_match_pins mp ON mp.match_id = m.id
      WHERE m.id = ${matchId}::uuid OR m.legacy_match_id = ${matchId}::uuid
      ORDER BY CASE WHEN m.id = ${matchId}::uuid THEN 0 ELSE 1 END
      LIMIT 1
    `;
    return (await hydrateMatchCrests(sql,rows))[0] ?? null;
  });
}


/**
 * Private server-only playback projection. Raw stream URLs are returned only
 * to the playback route, which enforces status, rights and the server unlock
 * before serializing any URL to a browser. Requires migration 0017.
 */
export async function getPostgresMatchPlaybackById(matchId: string) {
  if (!MATCH_UUID_PATTERN.test(matchId)) return null;
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT m.id, m.match_date, m.status,
             mm.video_url, mm.livestream_url, mm.audio_url, mm.media_mode
      FROM public.matches m
      LEFT JOIN public.public_match_media mm ON mm.match_id = m.id
      WHERE m.id = ${matchId}::uuid OR m.legacy_match_id = ${matchId}::uuid
      ORDER BY CASE WHEN m.id = ${matchId}::uuid THEN 0 ELSE 1 END
      LIMIT 1
    `;
    return rows[0] ?? null;
  });
}


/**
 * Lightweight public score/status snapshot. This reads rows maintained by the
 * independent sports sync; the fast viewer stream is a separate read path.
 * Do not include Prediction, provider secrets, or media playback URLs here.
 */
export async function listPostgresLiveScoreSnapshot(now = new Date()) {
  const from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const to = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
  return withFactsportPostgres(async sql => hydrateMatchCrests(sql, await sql`
    SELECT id, league, home_team, away_team, home_score, away_score,
           match_date, status, home_logo, away_logo, display_clock, source_updated_at,
           final_result_provider, final_result_verified_at,
           version, updated_at
    FROM public.matches
    WHERE match_date >= ${from}::timestamptz
      AND match_date <= ${to}::timestamptz
    ORDER BY match_date ASC, id ASC
    LIMIT 1500
  `));
}


/**
 * Live Center needs Media's approved playback metadata, not raw match_media.
 * The public_match_media view enforces ownership/licence, review and expiry.
 */
export async function listPostgresLiveCoverageWindow(input: { from: string; to: string }) {
  const from = new Date(input.from), to = new Date(input.to);
  if (!Number.isFinite(from.valueOf()) || !Number.isFinite(to.valueOf()) || from >= to ||
      to.getTime() - from.getTime() > 72 * 60 * 60 * 1000) {
    throw new Error('Invalid live coverage window');
  }
  return withFactsportPostgres(async sql => hydrateMatchCrests(sql, await sql`
    SELECT m.id, m.api_id, m.espn_id, m.league, m.home_team, m.away_team,
           m.home_score, m.away_score, m.match_date, m.status,
           m.home_logo, m.away_logo, m.venue, m.stage, m.match_group,
           m.display_clock, m.source_updated_at, m.version,
           mm.video_url, mm.livestream_url, mm.audio_url, mm.media_url,
           mm.stream_url, mm.media_mode
    FROM public.matches m
    LEFT JOIN public.public_match_media mm ON mm.match_id = m.id
    WHERE m.match_date >= ${from.toISOString()}::timestamptz
      AND m.match_date <= ${to.toISOString()}::timestamptz
    ORDER BY m.match_date ASC, m.id ASC
    LIMIT 1500
  `));
}

/** Shared read path for Media match centre and editorial generation. No new provider calls or writes. */
export async function getPostgresVerifiedHeadToHead(fixture: {id:string; home_team:string; away_team:string; match_date:string}, historicalRows: Array<Record<string,unknown>> = []) {
  const cutoff = new Date(fixture.match_date);
  if (!MATCH_UUID_PATTERN.test(fixture.id) || !Number.isFinite(cutoff.valueOf()) || !fixture.home_team || !fixture.away_team || sameTeamIdentity(fixture.home_team,fixture.away_team)) return null;
  const homeNames=historicalTeamNameVariants(fixture.home_team),awayNames=historicalTeamNameVariants(fixture.away_team);
  if(!homeNames.length||!awayNames.length)return null;
  const homeJson=JSON.stringify(homeNames),awayJson=JSON.stringify(awayNames);
  return withFactsportPostgres(async sql => {
    const rows = await sql`
      SELECT id::text AS id, espn_id, league, home_team, away_team, home_score, away_score, status,
             match_date, final_result_provider, final_result_verified_at
      FROM public.matches
      WHERE id <> ${fixture.id}::uuid AND match_date < LEAST(${cutoff.toISOString()}::timestamptz, now())
        AND ((lower(home_team) = ANY(ARRAY(SELECT jsonb_array_elements_text(${homeJson}::text::jsonb))) AND lower(away_team) = ANY(ARRAY(SELECT jsonb_array_elements_text(${awayJson}::text::jsonb))))
          OR (lower(home_team) = ANY(ARRAY(SELECT jsonb_array_elements_text(${awayJson}::text::jsonb))) AND lower(away_team) = ANY(ARRAY(SELECT jsonb_array_elements_text(${homeJson}::text::jsonb)))))
        AND status IN ('FT','FINISHED','AET')
        AND final_result_provider IN ('espn','football-data') AND final_result_verified_at IS NOT NULL
        AND home_score IS NOT NULL AND away_score IS NOT NULL
      ORDER BY match_date DESC, id DESC LIMIT 50
    `;
    return buildVerifiedHeadToHead(mergeVerifiedMeetingRows(rows.map(row => ({
      ...row, match_date: new Date(String(row.match_date)).toISOString(),
      final_result_verified_at: new Date(String(row.final_result_verified_at)).toISOString(),
    })), historicalRows), fixture);
  });
}

/** Homepage league tabs must not depend on the global 72-hour window.
 * Three bounded, indexed read-only slices, independently ordered.
 */
export async function listPostgresHomepageLeagueMatches(league:string,now=new Date()){
 if(!league||league.length>100||!Number.isFinite(now.valueOf()))throw Error('Invalid league home query');
 const start=new Date(now.getTime()-24*60*60*1000).toISOString();
 const end=new Date(now.getTime()+48*60*60*1000).toISOString();
 const cursor=now.toISOString();
 return withFactsportPostgres(async sql=>{
  const rows=await sql`
   WITH nearby AS (
     SELECT id FROM public.matches WHERE league=${league} AND match_date>=${start}::timestamptz AND match_date<=${end}::timestamptz
     ORDER BY match_date,id LIMIT 100
   ), upcoming AS (
     SELECT id FROM public.matches WHERE league=${league} AND match_date>=${cursor}::timestamptz
     AND status IN ('PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED')
     ORDER BY match_date,id LIMIT 15
   ), results AS (
     SELECT id FROM public.matches WHERE league=${league} AND match_date<${cursor}::timestamptz
     AND status IN ('FT','FINISHED','POST','ENDED','FULL TIME','AET','PEN','AWARDED','ABD')
     AND home_score IS NOT NULL AND away_score IS NOT NULL
     ORDER BY match_date DESC,id DESC LIMIT 15
   ), candidates AS (SELECT id FROM nearby UNION SELECT id FROM upcoming UNION SELECT id FROM results)
   SELECT m.id,m.api_id,m.espn_id,m.league,m.home_team,m.away_team,m.home_score,m.away_score,
          m.match_date,m.status,m.home_logo,m.away_logo,m.venue,m.stage,m.match_group,m.source,
          m.source_updated_at,m.version,m.display_clock,m.final_result_provider,m.final_result_verified_at
   FROM candidates c JOIN public.matches m ON m.id=c.id
   ORDER BY m.match_date,m.id
  `;
  return hydrateMatchCrests(sql,rows);
 });
}
