import postgres from 'postgres';
const overdue = "6 hours";
export default {
  async fetch(request, env) {
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/__internal/sports-freshness' ||
        !env.FACTSPORT_PREVIEW_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.FACTSPORT_PREVIEW_TOKEN) {
      return new Response('Not found', {status:404});
    }
    let sql;
    try {
      sql = postgres(env.FACTSPORT_HYPERDRIVE.connectionString, {max:1,fetch_types:false,connect_timeout:10,idle_timeout:5});
      const result = await sql.begin('read only', async tx => {
        const [identity] = await tx`SELECT current_database() AS database, current_user AS role, current_setting('transaction_read_only') AS read_only`;
        if(identity.database !== 'factsport_v2' || identity.role !== 'factsport_v2_reader' || identity.read_only !== 'on') throw new Error('unexpected_database_identity');
        const [summary] = await tx`
          SELECT now() AS observed_at,
            count(*)::int AS matches_total,
            count(DISTINCT nullif(btrim(league),''))::int AS competitions_total,
            count(DISTINCT nullif(btrim(source),''))::int AS providers_total,
            count(*) FILTER (WHERE upper(status) IN ('FT','FINISHED','POST','ENDED','FULL TIME','AET','PEN','AWARDED','ABD'))::int AS finished_matches,
            count(*) FILTER (WHERE upper(status) IN ('LIVE','IN_PLAY','INPLAY','1H','2H','HT','ET','BREAK'))::int AS live_matches,
            count(*) FILTER (WHERE source_updated_at >= now() - interval '6 hours')::int AS source_updated_within_6h,
            count(*) FILTER (WHERE source_updated_at >= '2026-12-11T08:25:00Z'::timestamptz)::int AS rows_updated_since_recovery,
            count(*) FILTER (WHERE final_result_provider = 'football-data' AND source_updated_at >= '2026-12-11T08:25:00Z'::timestamptz)::int AS fd_final_rows_updated_since_recovery,
            count(*) FILTER (WHERE upper(status) IN ('PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED') AND match_date < now() - interval '6 hours')::int AS overdue_scheduled_matches,
            count(*) FILTER (WHERE upper(status) IN ('PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED') AND match_date < now() - interval '6 hours' AND source='football-data' AND espn_id IS NULL)::int AS overdue_scheduled_fd_unlinked_matches,
            max(source_updated_at) AS latest_source_updated_at
          FROM public.matches
        `;
        const overdueByAge = await tx`
          SELECT CASE WHEN match_date >= now()-interval '48 hours' THEN '6h_to_48h'
                      WHEN match_date >= now()-interval '7 days' THEN '48h_to_7d'
                      WHEN match_date >= now()-interval '45 days' THEN '7d_to_45d'
                      ELSE 'over_45d' END AS age_bucket,
                 count(*)::int AS matches
          FROM public.matches
          WHERE upper(status) IN ('PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED')
            AND match_date < now()-interval '6 hours'
          GROUP BY 1 ORDER BY 1
        `;
        return {...identity,...summary,overdueByAge};
      });
      return Response.json({ok:true,dryRun:true,writesPerformed:0,...result},{headers:{'Cache-Control':'no-store'}});
    } catch (error) {
      return Response.json({ok:false,error:'freshness_probe_failed',sqlState:/^[A-Z0-9]{5}$/.test(error?.code || '')?error.code:null},{status:503,headers:{'Cache-Control':'no-store'}});
    } finally { if(sql) await sql.end().catch(()=>{}); }
  }
};
