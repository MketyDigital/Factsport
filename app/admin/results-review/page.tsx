export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';

export default async function MatchResultsReviewPage() {
  const authorization = await authorizeMediaEditorialAction('results_admin');
  if (!authorization.ok) return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
    <h1 className="text-xl font-black text-amber-950">Results review unavailable</h1>
    <p className="mt-2 text-sm text-amber-900">{authorization.error}</p>
  </main>;

  try {
    const cases = await withFactsportEditorialPostgres(sql => sql`
      SELECT c.id, c.reason, c.canonical_status, c.canonical_home_score,
        c.canonical_away_score, c.provider_status, c.provider_home_score,
        c.provider_away_score, c.enforced_home_score, c.enforced_away_score,
        c.observation_count, c.first_observed_at, c.last_observed_at,
        m.league, m.home_team, m.away_team, m.match_date
      FROM public.match_result_verification_cases c
      JOIN public.matches m ON m.id = c.match_id
      WHERE c.resolution_status = 'open'
      ORDER BY c.last_observed_at DESC, c.id DESC
      LIMIT 100
    `);
    return <section className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Match operations</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Final score review</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Football-data.org final scores are enforced only after repeated, complete full-time confirmation.
          When that verified score differs from ESPN’s saved full-time score, the enforced result and prior score appear here for editorial review.
          The fast live view continues to use ESPN while the match is live.
        </p>
      </header>
      {cases.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">No open final-score disagreements.</p> :
        <div className="space-y-4">{cases.map((item: any) => <article key={item.id} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700">Verified Football-data result · {item.league}</p>
              <h2 className="mt-1 text-lg font-black">{item.home_team} vs {item.away_team}</h2>
              <p className="mt-1 text-xs text-slate-500">{new Date(item.match_date).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC</p>
            </div>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{item.observation_count} confirmations</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Previously stored ESPN full-time score</p>
              <p className="mt-2 text-2xl font-black tabular-nums">{item.canonical_home_score ?? '—'} – {item.canonical_away_score ?? '—'}</p>
            </div>
            <div className="rounded-xl bg-blue-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Enforced Football-data full-time score</p>
              <p className="mt-2 text-2xl font-black tabular-nums text-blue-950">{item.enforced_home_score ?? item.provider_home_score} – {item.enforced_away_score ?? item.provider_away_score}</p>
              <p className="mt-1 text-xs text-blue-800">Provider status: {item.provider_status}</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">First seen {new Date(item.first_observed_at).toISOString()} · Last verified {new Date(item.last_observed_at).toISOString()}</p>
        </article>)}</div>}
    </section>;
  } catch (error) {
    console.error('Match result review queue unavailable', error);
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
      <h1 className="text-xl font-black text-amber-950">Results review database unavailable</h1>
      <p className="mt-2 text-sm text-amber-900">Apply the match-result review migrations and verify the editorial database connection.</p>
    </main>;
  }
}
