export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import ViewerDateTime from '@/app/components/ViewerDateTime';
import Link from 'next/link';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import ResultReviewActions from './ResultReviewActions';

const PAGE_SIZE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MatchResultsReviewPage({ searchParams }: {
  searchParams: { before?: string | string[] };
}) {
  const authorization = await authorizeMediaEditorialAction('results_admin');
  if (!authorization.ok) return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
    <h1 className="text-xl font-black text-amber-950">Results review unavailable</h1>
    <p className="mt-2 text-sm text-amber-900">{authorization.error}</p>
  </main>;

  const params = await searchParams;
  const cursor = typeof params.before === 'string' ? params.before : '';
  let beforeAt: string | null = null;
  let beforeId: string | null = null;
  if (cursor) {
    const separator = cursor.lastIndexOf('|');
    const instant = separator > 0 ? cursor.slice(0, separator) : '';
    const id = separator > 0 ? cursor.slice(separator + 1) : '';
    const parsedInstant = new Date(instant);
    if (!Number.isFinite(parsedInstant.getTime()) || !UUID.test(id)) {
      return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-xl font-black text-amber-950">Invalid review page</h1>
        <p className="mt-2 text-sm text-amber-900">Open the latest result review list and continue from there.</p>
        <Link href="/admin/results-review" className="mt-4 inline-block rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white">Latest reviews</Link>
      </main>;
    }
    beforeAt = parsedInstant.toISOString();
    beforeId = id;
  }

  try {
    const rows = await withFactsportEditorialPostgres(sql => sql`
      SELECT c.id, c.reason, c.canonical_status, c.canonical_home_score,
        c.canonical_away_score, c.provider_status, c.provider_home_score,
        c.provider_away_score, c.observation_count, c.first_observed_at,
        c.last_observed_at, c.enforced_at,
        m.league, m.home_team, m.away_team, m.match_date
      FROM public.match_result_verification_cases c
      JOIN public.matches m ON m.id = c.match_id
      WHERE c.resolution_status = 'open'
        AND (${beforeAt}::timestamptz IS NULL OR
          (c.last_observed_at, c.id) < (${beforeAt}::timestamptz, ${beforeId}::uuid))
      ORDER BY c.last_observed_at DESC, c.id DESC
      LIMIT ${PAGE_SIZE + 1}
    `);
    const hasOlderPage = rows.length > PAGE_SIZE;
    const cases = hasOlderPage ? rows.slice(0, PAGE_SIZE) : rows;
    const lastCase = cases[cases.length - 1];
    const nextCursor = hasOlderPage && lastCase
      ? encodeURIComponent(`${new Date(lastCase.last_observed_at).toISOString()}|${lastCase.id}`)
      : null;
    return <section className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Match operations</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Final score review</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          ESPN remains the saved result for linked matches while a Football-data score is reviewed.
          Accepting a proposed score requires two matching provider observations at least four minutes apart.
          A settled match cannot be changed here. Older cases that were applied before this review gate are clearly marked.
        </p>
      </header>
      {cases.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">No open result reviews on this page.</p> :
        <div className="space-y-4">{cases.map((item: any) => {
          const finalDisagreement = item.reason === 'final-score-disagreement';
          return <article key={item.id} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                  {finalDisagreement ? `Proposed Football-data result · ${item.league}` : `Result check · ${item.reason}`}
                </p>
                <h2 className="mt-1 text-lg font-black">{item.home_team} vs {item.away_team}</h2>
                <p className="mt-1 text-xs text-slate-500"><ViewerDateTime date={String(item.match_date)} format="full" /></p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Awaiting admin decision</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Saved ESPN full-time score</p>
                <p className="mt-2 text-2xl font-black tabular-nums">{item.canonical_home_score ?? '—'} – {item.canonical_away_score ?? '—'}</p>
                <p className="mt-1 text-xs text-slate-600">Saved status: {item.canonical_status}</p>
              </div>
              <div className="rounded-xl bg-blue-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Proposed Football-data score</p>
                <p className="mt-2 text-2xl font-black tabular-nums text-blue-950">{item.provider_home_score ?? '—'} – {item.provider_away_score ?? '—'}</p>
                <p className="mt-1 text-xs text-blue-800">Provider status: {item.provider_status}</p>
              </div>
            </div>
            {item.enforced_at ? <p className="mt-3 rounded-lg bg-orange-50 p-3 text-xs text-orange-900">
              This score was applied before the admin review gate. Keeping the saved ESPN result will restore the prior score only if no points have been distributed.
            </p> : null}
            <p className="mt-3 text-xs text-slate-500">First seen {new Date(item.first_observed_at).toISOString()} · Last observed {new Date(item.last_observed_at).toISOString()}</p>
            <ResultReviewActions id={item.id} canAcceptProvider={finalDisagreement} />
          </article>;
        })}</div>}
      {(cursor || hasOlderPage) && <nav aria-label="Result review pages" className="flex flex-wrap items-center justify-between gap-3">
        {cursor ? <Link href="/admin/results-review" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700">Latest reviews</Link> : <span />}
        {nextCursor ? <Link href={`/admin/results-review?before=${nextCursor}`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700">Older reviews</Link> : <span className="text-sm text-slate-500">No older reviews</span>}
      </nav>}
    </section>;
  } catch (error) {
    console.error('Match result review queue unavailable', error);
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
      <h1 className="text-xl font-black text-amber-950">Results review database unavailable</h1>
      <p className="mt-2 text-sm text-amber-900">Apply the match-result review migrations and verify the editorial database connection.</p>
    </main>;
  }
}
