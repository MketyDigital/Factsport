import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import ViewerDateTime from '@/app/components/ViewerDateTime';

// Invoked only from the authorized social workspace. No service-role fallback.
export default async function MatchDeliveryMonitor(){
  let rows;
  try{
    rows=await withFactsportEditorialPostgres(sql=>sql`
      SELECT delivery_id,match_id,event_type,detected_at::text,home_team,away_team,
        display_name,provider,status,attempts,available_at::text,updated_at::text,
        last_error_code,latest_outcome,provider_started_at::text,finished_at::text,
        has_provider_receipt,confirmed_destinations,expected_destinations,needs_reconciliation
      FROM public.media_social_match_delivery_operator
      ORDER BY needs_reconciliation DESC NULLS LAST,detected_at DESC,delivery_id LIMIT 50
    `);
  }catch{
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
      <h2 className="font-black">Match and daily social delivery monitor</h2>
      <p className="mt-2 text-sm">Delivery diagnostics unavailable. Verify migration 0066 and the editorial read grant. Scheduled publishing is unaffected.</p>
    </section>;
  }
  const unknown=rows.filter(r=>r.needs_reconciliation===true).length;
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <div><h2 className="text-xl font-black text-slate-900">Match and daily social delivery monitor</h2>
      <p className="mt-1 text-sm text-slate-600">Latest 50 deliveries, prioritizing unresolved provider outcomes. This is a read-only operational view, not a replay queue.</p></div>
    {unknown>0&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">{unknown} displayed deliveries need provider reconciliation. Verify the original destination before any manual action. Do not repost ambiguous results.</p>}
    {rows.length===0?<p className="text-sm text-slate-500">No match or daily delivery records yet.</p>:
      <div className="divide-y divide-slate-100">
        {rows.map(r=><article key={String(r.delivery_id)} className="space-y-2 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{r.event_type==='daily_fixtures'?'Daily fixtures':r.event_type==='daily_results'?'Daily results':String(r.home_team||'Home')+' vs '+String(r.away_team||'Away')}</h3>
            <span className={r.needs_reconciliation?'rounded-lg bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900':'rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700'}>{String(r.status).replaceAll('_',' ')}</span>
          </div>
          <p className="break-words text-xs text-slate-600">{String(r.event_type).replaceAll('_',' ')} · {String(r.display_name)} · {String(r.provider)} · {Number(r.attempts)} attempt(s)</p>
          <p className="text-xs text-slate-600">Detected: <ViewerDateTime date={String(r.detected_at)}/></p>
          <p className="text-xs text-slate-600">Provider handoff: {r.provider_started_at?'recorded':'not recorded'} · Receipt: {r.has_provider_receipt?'present':'not recorded'}</p>
          {r.confirmed_destinations!=null&&r.expected_destinations!=null&&<p className="text-xs text-slate-700">Confirmed destinations: {Number(r.confirmed_destinations)} / {Number(r.expected_destinations)}</p>}
          {r.last_error_code&&<p className="break-all text-xs text-amber-800">Diagnostic: {String(r.last_error_code)}</p>}
          <p className="break-all font-mono text-[11px] text-slate-500">Delivery: {String(r.delivery_id)}</p>
        </article>)}
      </div>}
  </section>;
}
