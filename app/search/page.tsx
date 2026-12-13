import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Search, SlidersHorizontal } from 'lucide-react';
import NewsArtwork from '@/app/components/NewsArtwork';
import { searchPublicEditorialArticles } from '@/lib/adapters/postgres-editorial';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Search FactSport Coverage',
  description: 'Search published FactSport football news and match analysis.',
  robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
};

type SearchParams = Promise<{ q?: string | string[]; page?: string | string[] } | undefined>;

export default async function MediaSearchPage({ searchParams }: { searchParams?: SearchParams }) {
  const params = (await searchParams) ?? {};
  const query = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : '';
  const requestedPage = typeof params.page === 'string' && /^\d+$/.test(params.page) ? Number(params.page) : 1;
  const page = Number.isSafeInteger(requestedPage) ? Math.min(100, Math.max(1, requestedPage)) : 1;
  const pageSize = 20;
  const backendReady = process.env.FACTSPORT_EDITORIAL_BACKEND === 'postgres';
  let currentPage = page;
  let searchDataUnavailable = false;
  let rows: any[] = [];
  if (backendReady && query) {
    try {
      rows = await searchPublicEditorialArticles({ query, limit: pageSize, offset: (page - 1) * pageSize });
      if (page > 1 && rows.length === 0) {
        rows = await searchPublicEditorialArticles({ query, limit: pageSize, offset: 0 });
        currentPage = 1;
      }
    } catch {
      rows = [];
      searchDataUnavailable = true;
    }
  }
  const total = Number(rows[0]?.total_count || 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="min-h-screen bg-[#F0F2F5] px-4 py-8 text-slate-900 sm:px-6 md:py-12">
      <div className="mx-auto max-w-5xl">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a1428] via-[#102854] to-[#0c4774] p-6 text-white shadow-xl md:p-9">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-cyan-300/10 blur-3xl" />
          <p className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">FactSport newsroom</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Search the coverage.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Find published stories by headline, summary, category or tag.</p>
          <form role="search" action="/search" method="get" className="relative z-10 mt-6 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="factsport-search" className="sr-only">Search published FactSport coverage</label>
            <div className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-white/15 bg-white px-4 text-slate-700 shadow-inner focus-within:ring-2 focus-within:ring-cyan-300">
              <Search size={18} className="shrink-0 text-blue-600" aria-hidden="true" />
              <input id="factsport-search" name="q" type="search" maxLength={100} defaultValue={query}
                placeholder="Search teams, competitions or stories"
                className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" />
            </div>
            <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-6 text-sm font-black text-[#0a1428] transition hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none">
              <Search size={16} aria-hidden="true" /> Search
            </button>
          </form>
        </section>

        {!backendReady ? (
          <div role="status" className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-950">
            News search is waiting for the public editorial database to be enabled.
          </div>
        ) : query ? (
          <section aria-labelledby="search-results-title" className="mt-8">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[.18em] text-blue-700">Search results</p>
                <h2 id="search-results-title" className="mt-1 text-xl font-black">“{query}”</h2>
                <p className="mt-1 text-xs font-semibold text-slate-700">{searchDataUnavailable ? 'Search is temporarily unavailable.' : `${total} ${total === 1 ? 'story' : 'stories'} found`}</p>
              </div>
              <span className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:inline-flex">
                <SlidersHorizontal size={13} aria-hidden="true" /> Published coverage
              </span>
            </div>

            {rows.length ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {rows.map((story: any) => (
                  <Link key={story.id} href={`/news/${story.slug}`} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 motion-reduce:transform-none motion-reduce:transition-none">
                    <div className="aspect-[16/9] overflow-hidden bg-[#0a1428]">
                      <NewsArtwork image={story.hero_media_key ? `/api/media/${story.hero_media_key}` : null} title={story.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none" />
                    </div>
                    <div className="p-5">
                      {story.category && <p className="text-[9px] font-black uppercase tracking-[.16em] text-blue-700">{story.category}</p>}
                      <h3 className="mt-2 line-clamp-3 text-lg font-black leading-snug text-slate-900 group-hover:text-blue-700">{story.title}</h3>
                      {story.excerpt && <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{story.excerpt}</p>}
                      <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-700">Read story <ArrowRight size={13} aria-hidden="true" /></span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div role="status" className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <Search size={24} className="mx-auto text-slate-400" aria-hidden="true" />
                <h3 className="mt-3 font-black">{searchDataUnavailable ? 'Search could not be completed' : 'No published stories found'}</h3>
                <p className="mt-1 text-sm text-slate-500">{searchDataUnavailable ? 'Refresh the page to try again.' : 'Try another team, competition or keyword.'}</p>
              </div>
            )}

            {totalPages > 1 && (
              <nav aria-label="Search result pages" className="mt-6 flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
                {currentPage > 1 ? <Link rel="prev" href={`/search?q=${encodeURIComponent(query)}&page=${currentPage - 1}`} className="rounded-lg px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50">Previous</Link> : <span />}
                <span className="text-xs font-semibold text-slate-500">Page {currentPage} of {totalPages}</span>
                {currentPage < totalPages ? <Link rel="next" href={`/search?q=${encodeURIComponent(query)}&page=${currentPage + 1}`} className="rounded-lg px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50">Next</Link> : <span />}
              </nav>
            )}
          </section>
        ) : (
          <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 text-slate-600 shadow-sm">
            Search published FactSport stories. Results include public newsroom content only.
          </div>
        )}
      </div>
    </div>
  );
}
