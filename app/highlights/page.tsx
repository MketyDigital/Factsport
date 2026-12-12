export const runtime = 'edge';
export const revalidate = 60;

import ViewerDateTime from '@/app/components/ViewerDateTime';
import { createClient } from '@supabase/supabase-js';
import { countPublicMatchHighlights, listPublicHighlightLeagues, listPublicMatchHighlightsPage } from '@/lib/adapters/postgres-homepage';
import { serializeJsonLd } from '@/lib/seo/json-ld';
import Link from "next/link";
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PlayCircle, Calendar, ArrowLeft, Tv, ShieldCheck, Trophy, ArrowRight, ChevronRight, ChevronLeft } from "lucide-react";

const ITEMS_PER_PAGE = 12;

type PublicHighlight = {
  id: string;
  highlight_id?: string | null;
  canonical_url?: string | null;
  thumbnail_url?: string | null;
  title?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  home_logo?: string | null;
  away_logo?: string | null;
  league?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  match_date?: string | null;
};

function PublicHighlightCard({ item }: { item: PublicHighlight }) {
  const homeTeam = item.home_team?.trim() || 'Home';
  const awayTeam = item.away_team?.trim() || 'Away';
  const title = item.title?.trim() || `${homeTeam} vs ${awayTeam}`;
  const hasScore = Number.isSafeInteger(item.home_score) && item.home_score! >= 0 &&
    Number.isSafeInteger(item.away_score) && item.away_score! >= 0;
  const matchDate = item.match_date ? new Date(item.match_date) : null;
  const dateLabel = matchDate && Number.isFinite(matchDate.getTime())
    ? <ViewerDateTime date={matchDate.toISOString()} format="date" fallback="Date unavailable" />
    : 'Date unavailable';
  const opensNewTab = Boolean(item.canonical_url);
  const href = item.canonical_url || `/match/${encodeURIComponent(item.id)}`;

  return (
    <Link
      href={href}
      target={opensNewTab ? '_blank' : undefined}
      rel={opensNewTab ? 'noopener noreferrer' : undefined}
      aria-label={`${opensNewTab ? 'Play highlight' : 'Open match center'}: ${title}${opensNewTab ? ' (opens in a new tab)' : ''}`}
      className="group min-w-0 flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-xl fs-editorial-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a1428]"
    >
      <div className="relative aspect-video overflow-hidden border-b border-slate-800 bg-black">
        {item.thumbnail_url && <img src={item.thumbnail_url} alt="" loading="lazy" decoding="async" className="fs-editorial-artwork absolute inset-0 h-full w-full object-cover" />}
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-tr from-slate-900/90 via-slate-900/50 to-slate-800/30" />
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center gap-6 opacity-90 transition-opacity duration-500 group-hover:opacity-50 motion-reduce:transition-none">
          <div className="flex h-12 w-12 items-center justify-center md:h-16 md:w-16">
            {item.home_logo ? <img src={item.home_logo} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain drop-shadow-2xl" /> : <span className="text-xs font-bold text-white">{homeTeam.slice(0, 3)}</span>}
          </div>
          <span className="text-xl font-black italic text-slate-300 drop-shadow-lg">VS</span>
          <div className="flex h-12 w-12 items-center justify-center md:h-16 md:w-16">
            {item.away_logo ? <img src={item.away_logo} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain drop-shadow-2xl" /> : <span className="text-xs font-bold text-white">{awayTeam.slice(0, 3)}</span>}
          </div>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex h-14 w-14 scale-90 items-center justify-center rounded-full bg-red-600/90 shadow-[0_0_25px_rgba(220,38,38,0.7)] backdrop-blur-sm transition-transform duration-300 group-hover:scale-110 motion-reduce:transform-none motion-reduce:transition-none">
            <PlayCircle className="ml-1 text-white" size={28} />
          </div>
        </div>
        <div className="absolute left-3 top-3">
          <span className="rounded-md border border-white/10 bg-black/60 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white shadow-lg backdrop-blur-md">{item.league || 'Football'}</span>
        </div>
        {hasScore && (
          <div className="absolute right-3 top-3">
            <span aria-label={`Score ${item.home_score} to ${item.away_score}`} className="rounded-md border border-white/10 bg-slate-900/80 px-2 py-1 text-[10px] font-black tracking-widest text-white shadow-lg backdrop-blur-md">{item.home_score} - {item.away_score}</span>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-4 bg-slate-900 p-4 md:p-5">
        <h2 className="line-clamp-2 text-sm font-black leading-snug text-white transition-colors group-hover:text-blue-400 md:text-base">{title}</h2>
        <div className="mt-auto flex items-center justify-between border-t border-slate-800 pt-3">
          <div className="flex items-center gap-1.5 text-slate-400"><Calendar size={12} aria-hidden="true" /><span className="text-[10px] font-bold uppercase tracking-widest">{dateLabel}</span></div>
          <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-300 transition-colors group-hover:text-red-400">Play <PlayCircle size={10} aria-hidden="true" /></span>
        </div>
      </div>
    </Link>
  );
}

export const metadata: Metadata = {
  title: 'Football Highlights & Goal Replays | FactSport',
  description: 'Watch the latest football highlights, goal replays, and match recaps from the top leagues worldwide.',
  openGraph: {
      title: 'Football Highlights & Goal Replays | FactSport',
      description: 'Watch the latest football highlights, goal replays, and match recaps from the top leagues worldwide.',
      type: 'website',
      siteName: 'FactSport',
  },
  twitter: {
      card: 'summary_large_image',
      title: 'Football Highlights & Goal Replays | FactSport',
      description: 'Watch the latest football highlights, goal replays, and match recaps from the top leagues worldwide.',
  }
};

export default async function HighlightsPage({ searchParams }: { searchParams: { league?: string, page?: string } }) {
  const resolvedParams = await searchParams;
  const rawLeague = resolvedParams.league || 'All';
  const currentLeague = rawLeague.length <= 80 ? rawLeague : 'All';
  const parsedPage = Number.parseInt(resolvedParams.page || '1', 10);
  const requestedPage = Number.isFinite(parsedPage) ? Math.min(417, Math.max(1, parsedPage)) : 1;
  const usePostgres = process.env.FACTSPORT_HIGHLIGHTS_BACKEND === 'postgres';

  let currentPage = requestedPage;
  let totalPages = 1;
  let dynamicLeagues: string[] = ['All'];
  let safeHighlights: any[] = [];
  let highlightsDataUnavailable = false;

  if (usePostgres) {
    try {
      const [leagues, count] = await Promise.all([
        listPublicHighlightLeagues(),
        countPublicMatchHighlights(currentLeague),
      ]);
      dynamicLeagues = ['All', ...leagues];
      totalPages = Math.max(1, Math.ceil(count / ITEMS_PER_PAGE));
      currentPage = Math.min(requestedPage, totalPages);
      safeHighlights = await listPublicMatchHighlightsPage({
        league: currentLeague,
        limit: ITEMS_PER_PAGE,
        offset: (currentPage - 1) * ITEMS_PER_PAGE,
      });
    } catch {
      highlightsDataUnavailable = true;
    }
  } else {
    if (process.env.NODE_ENV !== 'development') return notFound();
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { data: leagueData } = await supabase
      .from('matches')
      .select('league')
      .not('video_url', 'is', null)
      .neq('video_url', '');

    const uniqueLeagues = Array.from(new Set((leagueData || []).map((m: any) => m.league))).filter(Boolean).sort();
    dynamicLeagues = ['All', ...uniqueLeagues];

    let query = supabase
      .from('matches')
      .select('*', { count: 'exact' })
      .not('video_url', 'is', null)
      .neq('video_url', '')
      .order('match_date', { ascending: false });

    if (currentLeague !== 'All') query = query.ilike('league', '%' + currentLeague + '%');
    query = query.range((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE - 1);
    const result = await query;
    safeHighlights = result.data || [];
    totalPages = result.count ? Math.ceil(result.count / ITEMS_PER_PAGE) : 1;
  }

  const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Football Highlights & Goal Replays | FactSport',
      description: 'Watch the latest football highlights, goal replays, and match recaps from the top leagues worldwide.',
      url: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://factsport.com'}/highlights`
  };

  return (
    <div className="min-h-screen bg-[#0a1428] text-white font-sans pb-16 overflow-x-hidden selection:bg-red-500">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      
      <div className="bg-[#0f1c3a] border-b border-white/10 sticky top-0 z-40 shadow-2xl backdrop-blur-lg">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
                <Link href="/" aria-label="Back to FactSport home" className="p-2 bg-white/5 hover:bg-white/10 border border-white/5 rounded-full transition text-white active:scale-95">
                    <ArrowLeft size={18} aria-hidden="true" />
                </Link>
                <h1 className="text-lg md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                    <Tv className="text-red-500" size={20} /> Video Hub
                </h1>
            </div>
            <div className="hidden sm:flex items-center gap-1 bg-green-500/20 text-green-400 px-2 py-1 rounded border border-green-500/30">
                <ShieldCheck size={12} />
                <span className="text-[9px] font-bold uppercase tracking-widest">Official Sync</span>
            </div>
        </div>
        
        {dynamicLeagues.length > 1 && (
            <div className="w-full min-w-0 max-w-full border-t border-white/5 mt-2 bg-[#0a1428]/50 overflow-x-auto overscroll-x-contain scrollbar-hide">
                <div className="w-max max-w-none flex px-4 py-2.5 gap-2">
                    {dynamicLeagues.map((league) => (
                        <Link 
                            key={league} 
                            href={`/highlights?league=${encodeURIComponent(league)}&page=1`} 
                            scroll={false}
                            className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${currentLeague === league ? 'bg-red-600 border-red-500 text-white shadow-[0_0_10px_rgba(220,38,38,0.4)]' : 'bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-white'}`}
                        >
                            {league === 'Premier League' ? 'EPL' : league}
                        </Link>
                    ))}
                </div>
            </div>
        )}
      </div>

      <div className="max-w-7xl mx-auto px-4 mt-6">
        
        {safeHighlights.length > 0 ? (
            <>
                <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
                    {safeHighlights.map((item: PublicHighlight) => <PublicHighlightCard key={item.highlight_id || item.id} item={item} />)}
                </div>

                {totalPages > 1 && (
                    <div className="flex items-center justify-between bg-white/5 p-4 rounded-2xl border border-white/10 mt-8 shadow-sm">
                        <Link 
                            href={`/highlights?league=${encodeURIComponent(currentLeague)}&page=${currentPage - 1}`}
                            className={`px-4 py-2 flex items-center gap-2 rounded-xl text-xs font-black uppercase tracking-widest ${currentPage === 1 ? 'pointer-events-none opacity-30 bg-black/20 text-slate-500' : 'bg-blue-600 hover:bg-blue-500 text-white transition shadow-md'}`}
                        >
                            <ChevronLeft size={14}/> Prev
                        </Link>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Page {currentPage} of {totalPages}</span>
                        <Link 
                            href={`/highlights?league=${encodeURIComponent(currentLeague)}&page=${currentPage + 1}`}
                            className={`px-4 py-2 flex items-center gap-2 rounded-xl text-xs font-black uppercase tracking-widest ${currentPage === totalPages ? 'pointer-events-none opacity-30 bg-black/20 text-slate-500' : 'bg-blue-600 hover:bg-blue-500 text-white transition shadow-md'}`}
                        >
                            Next <ChevronRight size={14}/>
                        </Link>
                    </div>
                )}

            </>
        ) : (
            <div role="status" className="flex flex-col items-center justify-center py-24 bg-white/5 rounded-3xl border border-white/10 border-dashed shadow-2xl mx-4 backdrop-blur-sm mt-6">
                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-5 border border-white/10 shadow-inner">
                    <Tv className="text-slate-500" size={40} />
                </div>
                <h3 className="text-xl font-black text-white mb-2">{highlightsDataUnavailable ? 'Highlights are temporarily unavailable' : 'No Highlights Available'}</h3>
                <p className="text-xs text-slate-400 max-w-sm text-center leading-relaxed">
                    {highlightsDataUnavailable
                        ? 'Refresh the page to try again.'
                        : currentLeague === 'All'
                            ? "There are currently no match highlights to display. Check back after the next round of fixtures."
                            : `There are currently no highlights available for ${currentLeague}.`}
                </p>
                {!highlightsDataUnavailable && <Link href="/highlights?league=All&page=1" className="mt-8 bg-blue-600 text-white px-8 py-3 rounded-xl text-xs font-black hover:bg-blue-500 transition-all shadow-[0_0_20px_rgba(37,99,235,0.4)] active:scale-95 flex items-center gap-2">
                    <ArrowLeft size={14} /> Clear Filters
                </Link>}
            </div>
        )}
      </div>
    </div>
  );
}
