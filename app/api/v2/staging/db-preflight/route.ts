import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { getFactsportEditorialPostgresReadiness, withFactsportPostgres } from '@/lib/adapters/postgres-client';
import { getPostgresMatchById, getPostgresMatchPlaybackById, getPostgresTeamForm, listPostgresMatchesWindow } from '@/lib/adapters/postgres-matches';
import { getExternalData } from '@/app/lib/matchService';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

/**
 * CI-only, read-only database inventory over the staging Worker's Hyperdrive.
 * Middleware requires the short-lived staging token; production always returns
 * 404. No row data, connection strings, hostnames, or credentials are returned.
 */
export async function GET() {
  if (env.FACTSPORT_ENVIRONMENT !== 'staging') {
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  let phase = 'server_identity';
  try {
    const inventory = await withFactsportPostgres(async sql => {
      const [server] = await sql`
        SELECT current_database() AS database_name,
               current_user AS connected_role,
               (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls_enabled
      `;
      phase = 'media_table_inventory';
      const [tables] = await sql`
        SELECT
          to_regclass('public.external_identities') IS NOT NULL AS external_identities,
          to_regclass('public.media_editorial_memberships') IS NOT NULL AS media_editorial_memberships
      `;
      const rolesToCheck = [
        'factsport_v2_reader',
        'factsport_v2_schedule_writer',
        'factsport_v2_espn_writer',
        'factsport_v2_editorial_writer',
        'factsport_v2_media_automation_writer',
        'factsport_v2_social_dispatcher',
        'factsport_v2_media_broadcast_admin',
        'factsport_v2_broadcast_token_issuer',
        'factsport_v2_media_access_admin',
        'factsport_v2_prediction_api',
      ];
      phase = 'role_inventory';
      const roles = await sql`
        SELECT rolname, rolsuper, rolcreaterole, rolcreatedb
        FROM pg_roles
        WHERE rolname::text IN ${sql(rolesToCheck)}
        ORDER BY rolname
      `;
      phase = 'match_detail_reader_grants';
      const [matchDetailReader] = await sql`
        SELECT
          has_table_privilege('factsport_v2_reader', 'public.matches', 'SELECT') AS matches_readable,
          has_column_privilege('factsport_v2_reader', 'public.matches', 'legacy_match_id', 'SELECT') AS legacy_match_id_readable,
          has_column_privilege('factsport_v2_reader', 'public.matches', 'display_clock', 'SELECT') AS display_clock_readable,
          has_column_privilege('factsport_v2_reader', 'public.matches', 'provider_widget_id', 'SELECT') AS provider_widget_id_readable,
          has_table_privilege('factsport_v2_reader', 'public.public_match_pins', 'SELECT') AS public_pins_readable,
          has_table_privilege('factsport_v2_reader', 'public.public_match_media', 'SELECT') AS public_media_readable
      `;
      phase = 'competition_read_model_inventory';
      const [competitionReadModel] = await sql`
        SELECT
          has_table_privilege('factsport_v2_reader', 'public.public_competition_standings', 'SELECT') AS standings_view_readable,
          has_table_privilege('factsport_v2_reader', 'public.public_competition_player_stats', 'SELECT') AS player_stats_view_readable,
          (SELECT count(*)::integer FROM public.public_competition_standings) AS current_standings_rows,
          (SELECT count(*)::integer FROM public.public_competition_player_stats) AS current_player_stats_rows,
          (SELECT max(source_updated_at) FROM public.public_competition_standings) AS standings_updated_at,
          (SELECT max(source_updated_at) FROM public.public_competition_player_stats) AS player_stats_updated_at
      `;
      phase = 'sports_data_coverage_inventory';
      const [sportsDataProbe] = await sql`
        SELECT
          count(*)::integer AS matches_total,
          count(DISTINCT nullif(btrim(league), ''))::integer AS competitions_total,
          count(DISTINCT nullif(btrim(source), ''))::integer AS providers_total,
          count(*) FILTER (WHERE upper(status) IN ('LIVE', 'IN_PLAY', 'INPLAY', '1H', '2H', 'HT', 'ET', 'BREAK'))::integer AS live_matches,
          count(*) FILTER (WHERE upper(status) IN ('FT', 'FINISHED', 'POST', 'ENDED', 'FULL TIME', 'AET', 'PEN', 'AWARDED', 'ABD'))::integer AS finished_matches,
          count(*) FILTER (WHERE source_updated_at >= now() - interval '6 hours')::integer AS source_updated_within_6h,
          count(*) FILTER (WHERE source_updated_at IS NULL)::integer AS source_update_missing,
          count(*) FILTER (WHERE source_updated_at < now() - interval '24 hours')::integer AS source_update_older_24h,
          false AS source_updated_at_is_provider_poll_receipt,
          'last match-row source/content write; not a provider polling receipt'::text AS source_updated_at_semantics,
          count(*) FILTER (
            WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
              AND match_date < now() - interval '6 hours'
          )::integer AS overdue_scheduled_matches,
          count(*) FILTER (
            WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
              AND match_date < now() - interval '6 hours' AND espn_id IS NOT NULL
          )::integer AS overdue_scheduled_espn_linked_matches,
          count(*) FILTER (
            WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
              AND match_date < now() - interval '6 hours'
              AND source = 'football-data' AND espn_id IS NULL
          )::integer AS overdue_scheduled_fd_unlinked_matches,
          (
            SELECT coalesce(json_agg(json_build_object(
              'age_bucket', age_bucket,
              'espn_linked', espn_linked,
              'football_data_unlinked', football_data_unlinked,
              'other_source_unlinked', other_source_unlinked,
              'total', total
            ) ORDER BY sort_order), '[]'::json)
            FROM (
              SELECT
                CASE
                  WHEN match_date >= now() - interval '48 hours' THEN '6h_to_48h'
                  WHEN match_date >= now() - interval '7 days' THEN '48h_to_7d'
                  ELSE 'over_7d'
                END AS age_bucket,
                CASE
                  WHEN match_date >= now() - interval '48 hours' THEN 1
                  WHEN match_date >= now() - interval '7 days' THEN 2
                  ELSE 3
                END AS sort_order,
                count(*) FILTER (WHERE espn_id IS NOT NULL)::integer AS espn_linked,
                count(*) FILTER (WHERE source = 'football-data' AND espn_id IS NULL)::integer AS football_data_unlinked,
                count(*) FILTER (WHERE source IS DISTINCT FROM 'football-data' AND espn_id IS NULL)::integer AS other_source_unlinked,
                count(*)::integer AS total
              FROM public.matches
              WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
                AND match_date < now() - interval '6 hours'
              GROUP BY 1, 2
            ) AS overdue_linkage_buckets
          ) AS overdue_scheduled_linkage_buckets,
          (
            SELECT coalesce(json_agg(json_build_object('age_bucket', age_bucket, 'matches', matches) ORDER BY sort_order), '[]'::json)
            FROM (
              SELECT 1 AS sort_order, '6h_to_48h'::text AS age_bucket,
                count(*) FILTER (WHERE match_date >= now() - interval '48 hours' AND match_date < now() - interval '6 hours')::integer AS matches
              FROM public.matches
              WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
              UNION ALL
              SELECT 2, '48h_to_7d',
                count(*) FILTER (WHERE match_date >= now() - interval '7 days' AND match_date < now() - interval '48 hours')::integer
              FROM public.matches
              WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
              UNION ALL
              SELECT 3, 'over_7d',
                count(*) FILTER (WHERE match_date < now() - interval '7 days')::integer
              FROM public.matches
              WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
            ) AS age_buckets
          ) AS overdue_scheduled_age_buckets,
          (
            SELECT coalesce(json_agg(json_build_object(
              'competition', competition,
              '6h_to_48h', six_hours_to_48_hours,
              '48h_to_7d', forty_eight_hours_to_7_days,
              'over_7d', over_7_days,
              'total', total
            ) ORDER BY total DESC, competition), '[]'::json)
            FROM (
              SELECT
                coalesce(nullif(btrim(league), ''), '(blank)') AS competition,
                count(*) FILTER (WHERE match_date >= now() - interval '48 hours' AND match_date < now() - interval '6 hours')::integer AS six_hours_to_48_hours,
                count(*) FILTER (WHERE match_date >= now() - interval '7 days' AND match_date < now() - interval '48 hours')::integer AS forty_eight_hours_to_7_days,
                count(*) FILTER (WHERE match_date < now() - interval '7 days')::integer AS over_7_days,
                count(*)::integer AS total
              FROM public.matches
              WHERE upper(status) IN ('PRE_MATCH', 'SCHEDULED', 'PRE', 'NS', 'UPCOMING', 'TBD', 'TIMED', 'DELAYED')
                AND match_date < now() - interval '6 hours'
              GROUP BY 1
            ) AS overdue_by_competition
          ) AS overdue_scheduled_by_competition,
          min(match_date) AS earliest_match_date,
          max(match_date) AS latest_match_date,
          max(source_updated_at) AS latest_source_updated_at,
          extract(epoch FROM (now() - max(source_updated_at)))::integer AS latest_source_age_seconds,
          (
            SELECT coalesce(json_agg(json_build_object('status', status, 'matches', match_count) ORDER BY match_count DESC), '[]'::json)
            FROM (
              SELECT coalesce(nullif(btrim(status), ''), '(blank)') AS status, count(*)::integer AS match_count
              FROM public.matches
              GROUP BY 1
            ) AS status_counts
          ) AS status_counts,
          (
            SELECT coalesce(json_agg(json_build_object('competition', competition, 'matches', match_count) ORDER BY match_count DESC), '[]'::json)
            FROM (
              SELECT coalesce(nullif(btrim(league), ''), '(blank)') AS competition, count(*)::integer AS match_count
              FROM public.matches
              GROUP BY 1
            ) AS competition_counts
          ) AS competition_counts
        FROM public.matches
      `;
      phase = 'migration_tracking_inventory';
      const migrationTables = await sql`
        SELECT table_schema, table_name
        FROM information_schema.tables
        WHERE table_type = 'BASE TABLE'
          AND table_name ~* '(migration|schema_version)'
        ORDER BY table_schema, table_name
      `;
      return {
        database: server.database_name,
        connectedRole: server.connected_role,
        tlsEnabled: server.tls_enabled === true,
        targetDatabaseMatches: server.database_name === 'factsport_v2',
        runtimeFlags: {
          stagingEnvironment: env.FACTSPORT_ENVIRONMENT === 'staging',
          matchesReader: (env.FACTSPORT_MATCHES_BACKEND ?? process.env.FACTSPORT_MATCHES_BACKEND) === 'postgres',
          matchDetailReader: (env.FACTSPORT_MATCH_DETAIL_BACKEND ?? process.env.FACTSPORT_MATCH_DETAIL_BACKEND) === 'postgres',
          editorialReader: (((env as unknown as Record<string, unknown>).FACTSPORT_EDITORIAL_BACKEND as string | undefined) ??
            process.env.FACTSPORT_EDITORIAL_BACKEND) === 'postgres',
        },
        requiredMediaTables: tables,
        discoveredMigrationTrackingTables: migrationTables,
        matchDetailReader: {
          ...matchDetailReader,
          ready: Object.values(matchDetailReader || {}).every(value => value === true),
        },
        competitionReadModel: {
          ...competitionReadModel,
          ready: competitionReadModel?.standings_view_readable === true &&
            competitionReadModel?.player_stats_view_readable === true,
        },
        sportsDataProbe,
        roleInventory: rolesToCheck.map(name => {
          const role = roles.find(item => item.rolname === name);
          return role ? {
            name,
            exists: true,
            superuser: role.rolsuper,
            canCreateRoles: role.rolcreaterole,
            canCreateDatabases: role.rolcreatedb,
          } : { name, exists: false };
        }),
      };
    });

    phase = 'match_detail_runtime_probe';
    let matchDetailRuntimeProbe: Record<string, unknown> = { ready: false, matchAvailable: false };
    try {
      const [candidate] = await withFactsportPostgres(sql => sql`
        SELECT id FROM public.matches ORDER BY match_date ASC, id ASC LIMIT 1
      `);
      if (candidate?.id) {
        const matchId = String(candidate.id);
        const match = await getPostgresMatchById(matchId);
        if (!match) throw new Error('match_adapter_empty');
        phase = 'match_detail_playback_query';
        await getPostgresMatchPlaybackById(matchId);
        phase = 'match_detail_home_form_connection';
        await withFactsportPostgres(sql => sql`SELECT 1 AS connection_ok`);
        phase = 'match_detail_home_form_query';
        await getPostgresTeamForm(String(match.home_team || ''));
        phase = 'match_detail_away_form_query';
        await getPostgresTeamForm(String(match.away_team || ''));
        phase = 'match_detail_external_enrichment';
        await getExternalData(match);
        matchDetailRuntimeProbe = { ready: true, matchAvailable: true };
      }
    } catch (cause: unknown) {
      const rawCode = cause && typeof cause === 'object' && 'code' in cause
        ? String((cause as { code?: unknown }).code || '') : '';
      const message = cause instanceof Error ? cause.message.toLowerCase() : '';
      matchDetailRuntimeProbe = {
        ready: false,
        matchAvailable: false,
        phase,
        sqlState: /^[A-Z0-9]{5}$/.test(rawCode) ? rawCode : 'none',
        errorClass: cause instanceof Error ? cause.name : 'Unknown',
        errorHint: /econnreset|connection reset/.test(message) ? 'connection_reset'
          : /econnrefused|connection refused/.test(message) ? 'connection_refused'
          : /etimedout|timeout|timed out|connect_timeout/.test(message) ? 'connection_timeout'
          : /too many connections|connection slots/.test(message) ? 'connection_limit'
          : /socket hang up|socket closed|connection terminated/.test(message) ? 'connection_terminated'
          : /prepared statement/.test(message) ? 'prepared_statement'
          : /permission|not allowed|denied/.test(message) ? 'permission'
          : /does not exist|undefined|relation/.test(message) ? 'schema_or_view'
          : /connection|socket/.test(message) ? 'connection_other'
          : 'query_failed',
      };
    }
    // Reproduce the exact team-filtered page read under the staging reader
    // role. Return counts and sanitized failure classes only, never match rows.
    let teamMatchesProbe: Record<string, unknown> = { ready: false };
    try {
      const from = new Date();
      const to = new Date();
      from.setMonth(from.getMonth() - 2);
      to.setMonth(to.getMonth() + 2);
      phase = 'team_matches_window_query';
      const matches = await listPostgresMatchesWindow({
        from: from.toISOString(), to: to.toISOString(), teamFilter: 'Arsenal',
      });
      phase = 'team_matches_form_query';
      let formCount = 0;
      try {
        formCount = (await getPostgresTeamForm('Arsenal')).length;
      } catch (cause: unknown) {
        const rawCode = cause && typeof cause === 'object' && 'code' in cause
          ? String((cause as { code?: unknown }).code || '') : '';
        teamMatchesProbe = {
          ready: false, phase,
          matchCount: matches.length,
          sqlState: /^[A-Z0-9]{5}$/.test(rawCode) ? rawCode : 'none',
          errorClass: cause instanceof Error ? cause.name : 'Unknown',
        };
      }
      if (!teamMatchesProbe.phase) {
        teamMatchesProbe = { ready: true, matchCount: matches.length, formCount };
      }
    } catch (cause: unknown) {
      const rawCode = cause && typeof cause === 'object' && 'code' in cause
        ? String((cause as { code?: unknown }).code || '') : '';
      teamMatchesProbe = {
        ready: false, phase,
        sqlState: /^[A-Z0-9]{5}$/.test(rawCode) ? rawCode : 'none',
        errorClass: cause instanceof Error ? cause.name : 'Unknown',
      };
    }
    const editorialRuntime = await getFactsportEditorialPostgresReadiness();
    const ok = inventory.targetDatabaseMatches && inventory.tlsEnabled;
    const error = !ok
      ? inventory.targetDatabaseMatches ? 'tls_not_verified' : 'unexpected_database'
      : undefined;
    return NextResponse.json({ ...inventory, matchDetailRuntimeProbe, teamMatchesProbe, editorialRuntime, ok, error }, {
      status: ok ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (cause: unknown) {
    const rawCode = cause && typeof cause === 'object' && 'code' in cause
      ? String((cause as { code?: unknown }).code || '') : '';
    const sqlState = /^[A-Z0-9]{5}$/.test(rawCode) ? rawCode : 'none';
    const errorClass = cause instanceof Error ? cause.name : 'Unknown';
    const message = cause instanceof Error ? cause.message.toLowerCase() : '';
    const errorHint = /connection|socket|timeout|terminated|closed/.test(message) ? 'connection'
      : /permission|not allowed|denied/.test(message) ? 'permission'
      : /does not exist|undefined|relation/.test(message) ? 'schema_or_view'
      : 'query_failed';
    return NextResponse.json({
      ok: false,
      error: 'factsport_staging_database_preflight_unavailable',
      phase,
      sqlState,
      errorClass,
      errorHint,
    }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
