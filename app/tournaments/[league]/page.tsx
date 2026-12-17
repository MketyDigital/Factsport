export const runtime = 'edge';
export const revalidate = 60;

import { listPostgresLeagueMatches, listPostgresLeagueEditions } from '@/lib/adapters/postgres-matches';
import Link from 'next/link';
import { Metadata, ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';
import { ChevronLeft, Trophy, Calendar, CheckCircle, Search, CalendarDays, BarChart2, Star, Shield, Info, MapPin } from 'lucide-react';
import LeagueMatchGroup from '@/app/components/LeagueMatchGroup';
import LiveStandings from '@/app/components/LiveStandings';
import ServerLeagueLeaders from '@/app/components/ServerLeagueLeaders';
import { summarizeRecordedCompetition } from '@/lib/media/tournament-explorer.mjs';
import { isFinishedMatchStatus, isLiveMatchStatus, isScheduledMatchStatus } from '@/lib/media/match-phase';
import { getPublicMediaCompetition, PUBLIC_MEDIA_STANDINGS_NAMES } from '@/lib/media/competition-catalog';

export async function generateMetadata({ params }: { params: Promise<{ league: string }> }, parent: ResolvingMetadata): Promise<Metadata> {
    const resolvedParams = await params;
    const leagueName = decodeURIComponent(resolvedParams.league);
    const competition = getPublicMediaCompetition(leagueName);
    if (!competition) return { title: 'Competition Not Found | FactSport', robots: { index: false, follow: false } };

    return {
        title: `${competition.name} Fixtures & Results | FactSport`,
        description: `Follow ${competition.name} fixtures, results, match stages and edition statistics when verified competition data is available.`,
    };
}

// Map leagues to custom luxury brand styling
const LEAGUE_STYLES: Record<string, { themeClass: string; gradient: string; accent: string }> = {
    'World Cup': {
        themeClass: 'from-[#8A2387] via-[#E94057] to-[#F27121]',
        gradient: 'bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-700',
        accent: 'text-amber-400 border-amber-500/30 bg-amber-500/10',
    },
    'Euros': {
        themeClass: 'from-[#00c6ff] to-[#0072ff]',
        gradient: 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-800',
        accent: 'text-blue-400 border-blue-500/30 bg-blue-500/10',
    },
    'Champions League': {
        themeClass: 'from-[#1f4068] via-[#162447] to-[#1b1a17]',
        gradient: 'bg-gradient-to-r from-[#112240] via-[#0a192f] to-[#1b1a17]',
        accent: 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10',
    },
    'Copa America': {
        themeClass: 'from-[#11998e] to-[#38ef7d]',
        gradient: 'bg-gradient-to-r from-emerald-600 via-teal-600 to-green-700',
        accent: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
    },
    'AFCON': {
        themeClass: 'from-[#F3904F] to-[#3B4371]',
        gradient: 'bg-gradient-to-r from-orange-600 via-amber-600 to-yellow-700',
        accent: 'text-orange-400 border-orange-500/30 bg-orange-500/10',
    }
};

// Remove generateMockMatchesFor completely

export default async function TournamentDetailsPage({ params, searchParams }: { params: Promise<{ league: string }>; searchParams?: Promise<{ edition?: string | string[] }> }) {
    const resolvedParams = await params;
    const leagueName = decodeURIComponent(resolvedParams.league);

    const competition = getPublicMediaCompetition(leagueName);
    if (!competition || process.env.FACTSPORT_MATCHES_BACKEND !== 'postgres') notFound();
    // The adapter selects this exact public match projection; bind the inferred driver rows to the client component contract.
    let matches: Parameters<typeof LeagueMatchGroup>[0]['matches'] = [];
    let matchesDataUnavailable = false;
    let editions: { edition: string; match_count: number }[] = [];
    let selectedEdition = 'unknown';
    try {
        editions = (await listPostgresLeagueEditions(leagueName)).map(row=>({edition:String(row.edition),match_count:Number(row.match_count)}));
        const requested = (await searchParams)?.edition;
        selectedEdition = typeof requested === 'string' && editions.some(row=>row.edition===requested)
            ? requested : editions[0]?.edition || 'unknown';
        matches = await listPostgresLeagueMatches(leagueName, 1000, selectedEdition) as unknown as Parameters<typeof LeagueMatchGroup>[0]['matches'];
    } catch {
        matchesDataUnavailable = true;
    }
    const editionCount = editions.find(row=>row.edition===selectedEdition)?.match_count ?? matches.length;
    const partialEdition = editionCount > matches.length;
    const summary = summarizeRecordedCompetition(matches, selectedEdition);
    const metrics = [
        { label: 'Recorded completed matches', value: summary.completed },
        { label: 'Live matches', value: summary.live },
        { label: 'Upcoming fixtures', value: summary.upcoming },
        { label: 'Goals in verified results', value: summary.goals },
        { label: 'Goals per verified match', value: summary.goalsPerMatch?.toFixed(2) ?? null },
        { label: 'Drawn verified matches', value: summary.draws },
        { label: 'Team clean sheets in verified matches', value: summary.cleanSheets },
    ];

    const style = LEAGUE_STYLES[leagueName] || {
        themeClass: 'from-[#1e293b] to-[#0f172a]',
        gradient: 'bg-gradient-to-r from-slate-700 via-slate-800 to-slate-900',
        accent: 'text-slate-400 border-slate-700/30 bg-slate-700/10',
    };

    const hasLive = matches.some(m => isLiveMatchStatus(m.status));
    const hasUpcoming = matches.some(m => isScheduledMatchStatus(m.status) &&
        Number.isFinite(Date.parse(m.match_date)) && Date.parse(m.match_date) >= Date.now());
    const tournamentStatus = matchesDataUnavailable ? 'Data unavailable' : hasLive ? 'Live now' : hasUpcoming ? 'Upcoming' :
        matches.length > 0 && !partialEdition && matches.every(m => isFinishedMatchStatus(m.status)) ? 'Matches completed' :
        matches.length > 0 ? 'Status unconfirmed' : 'No fixtures yet';
    const seasonLabel=selectedEdition!=='unknown'?`Fixture season ${selectedEdition}`:'Season unavailable';

    return (
        <div className="min-h-screen bg-[#070d19] text-white pb-24 font-sans selection:bg-blue-600/30 select-none">
            
            {/* BRANDED JUMBOTRON HEADER */}
            <div className={`relative overflow-hidden pt-6 pb-12 px-4 md:px-8 border-b border-white/5`}>
                {/* Background color block based on the league theme */}
                <div className={`absolute inset-0 bg-gradient-to-br ${style.themeClass} opacity-15 mix-blend-color-dodge`}></div>
                <div className="absolute inset-0 bg-radial-gradient(ellipse_60%_80%_at_50%_-20%,rgba(59,130,246,0.15),transparent)"></div>
                
                <div className="relative z-10 max-w-6xl mx-auto space-y-4">
                    <div className="flex items-center justify-between">
                        <Link href="/tournaments" className="text-[10px] md:text-xs font-black uppercase tracking-widest text-slate-400 hover:text-white inline-flex items-center gap-1.5 transition-colors bg-white/5 border border-white/5 px-3.5 py-2 rounded-xl">
                            <ChevronLeft size={13} className="text-blue-500" /> Tournaments Hub
                        </Link>
                        {hasLive && (
                            <span className="bg-red-600 text-white text-[8px] md:text-[9px] font-black px-2.5 py-1 rounded-md tracking-[0.15em] uppercase flex items-center gap-1 motion-safe:animate-pulse border border-red-500 shadow-lg">
                                <span className="w-1.5 h-1.5 bg-white rounded-full"></span> Matches Live Now
                            </span>
                        )}
                    </div>

                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-4">
                        <div className="space-y-2">
                            <span className={`inline-block text-[9px] font-black uppercase tracking-[0.2em] px-2.5 py-1 rounded-md border ${style.accent}`}>
                                {seasonLabel}
                            </span>
                            <h1 className="text-3xl md:text-5xl font-black uppercase tracking-tighter text-white drop-shadow-lg flex items-center gap-3">
                                <Trophy className="text-yellow-500 shrink-0" size={32} /> {leagueName}
                            </h1>
                            <p className="text-slate-400 text-xs font-semibold leading-relaxed tracking-wide max-w-xl">
                                Browse fixtures, results and competition stages when verified match data is available.
                            </p>
                        </div>

                        {/* Quick Stats Panel */}
                        <div className="bg-[#0f1c3a]/80 backdrop-blur-md border border-white/5 rounded-2xl p-4 flex items-center gap-6 shadow-xl shrink-0">
                            <div>
                                <span className="text-[8px] text-slate-400 font-black tracking-widest uppercase block">Match Count</span>
                                <span className="text-lg font-black text-white">{matchesDataUnavailable ? 'Unavailable' : `${editionCount.toLocaleString('en-GB')} Matches`}</span>
                            </div>
                            <div className="w-px h-8 bg-white/10"></div>
                            <div>
                                <span className="text-[8px] text-slate-400 font-black tracking-widest uppercase block">Edition Status</span>
                                {hasLive ? (
                                    <span className="text-xs font-black text-red-300 uppercase tracking-wider flex items-center gap-1 mt-1 motion-safe:animate-pulse">
                                        <span className="w-1.5 h-1.5 bg-red-500 rounded-full"></span> {tournamentStatus}
                                    </span>
                                ) : (
                                    <span className="text-xs font-black text-blue-300 uppercase tracking-wider flex items-center gap-1 mt-1">
                                        {tournamentStatus}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* BODY COMPONENT LAYOUT */}
            <div className="max-w-6xl mx-auto px-4 mt-8 space-y-8">

                {!matchesDataUnavailable && selectedEdition !== 'unknown' && summary.recorded > 0 && (
                    <section aria-labelledby="competition-statistics-title" className="rounded-2xl border border-white/10 bg-[#0f1c3a]/80 p-4 md:p-6">
                        <h2 id="competition-statistics-title" className="text-sm font-black uppercase tracking-wider text-white">Edition statistics · {selectedEdition}</h2>
                        <p className="mt-2 text-xs leading-relaxed text-slate-300">Recorded fixtures: {summary.recorded} of {editionCount}. Goal, draw and clean-sheet figures cover {summary.verifiedResults} verified final results; shootouts, awarded and unverified results are excluded. Figures describe available records, not necessarily the entire edition.</p>
                        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {metrics.filter(metric => metric.value !== null).map(metric => (
                                <div key={metric.label} className="rounded-xl bg-slate-900/80 border border-white/5 p-3">
                                    <dt className="text-[11px] font-medium text-slate-300">{metric.label}</dt>
                                    <dd className="mt-1 text-2xl font-black tabular-nums text-white">{metric.value}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* LEFT COLUMN: MATCHES & BRACKET */}
                    <div className="lg:col-span-2 space-y-6">
                        <div className="flex items-center gap-2 border-b border-white/5 pb-2">
                            <CalendarDays size={16} className="text-blue-500" />
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-300">
                                Fixtures & results
                            </h3>
                        </div>
                        
                        {editions.length>0&&<form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
                            <label className="flex-1 text-xs text-slate-200">Season
                                <select name="edition" defaultValue={selectedEdition} className="mt-1 block w-full rounded-lg bg-slate-800 p-2 text-white">
                                    {editions.map(row=><option key={row.edition} value={row.edition}>{row.edition==='unknown'?'Other fixtures':row.edition} · {row.match_count} matches</option>)}
                                </select>
                            </label>
                            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white focus-visible:ring-2 focus-visible:ring-blue-400">View edition</button>
                        </form>}
                        {partialEdition&&!matchesDataUnavailable&&<p role="status" className="rounded-xl border border-amber-500/40 bg-amber-950 p-3 text-xs text-amber-100">Showing {matches.length} of {editionCount} fixtures this season. Some fixtures are not shown.</p>}
                        {matches.length > 0 ? <LeagueMatchGroup key={selectedEdition} leagueName={`${leagueName} Matches`} matches={matches} editionManagedByPage /> :
                            <p role="status" className="rounded-2xl border border-white/10 bg-white/5 p-6 text-sm text-slate-300">{matchesDataUnavailable ? 'Fixture data could not be loaded right now. Refresh the page to try again.' : 'No fixtures are available for this competition yet.'}</p>}
                    </div>

                    {/* RIGHT COLUMN: STANDINGS PREVIEW */}
                    <div className="lg:col-span-1 space-y-6">
                        <div className="flex items-center gap-2 border-b border-white/5 pb-2">
                            <BarChart2 size={16} className="text-yellow-500" />
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-300">
                                {PUBLIC_MEDIA_STANDINGS_NAMES.has(leagueName) ? 'League Standings' : 'Competition Tables'}
                            </h3>
                        </div>

                        {(PUBLIC_MEDIA_STANDINGS_NAMES.has(leagueName) || competition.knockoutBracket) ? (
                            <div className="bg-[#0f1c3a]/80 backdrop-blur-md rounded-3xl shadow-2xl border border-white/5 overflow-hidden">
                                 <div className="p-4 border-b border-white/5 flex justify-between items-center bg-[#0a1428]/80">
                                     <h3 className="text-white font-black uppercase tracking-widest text-[10px] flex items-center gap-1.5">
                                         <Star size={12} className="text-yellow-500" /> League Table
                                     </h3>
                                     {PUBLIC_MEDIA_STANDINGS_NAMES.has(leagueName) && (
                                     <Link
                                         href={`/standings?league=${encodeURIComponent(leagueName)}`}
                                         className="text-[9px] text-blue-400 font-black uppercase tracking-wider hover:text-blue-300 bg-white/5 px-2.5 py-1 rounded-md border border-white/5 transition-colors"
                                     >
                                         Current standings
                                     </Link>
                                     )}
                                 </div>
                                 <div className="p-3">
                                     <LiveStandings key={`${leagueName}-${selectedEdition}`} edition={selectedEdition} leagueName={leagueName} preferTable={PUBLIC_MEDIA_STANDINGS_NAMES.has(leagueName)} />
                                 </div>
                            </div>
                        ) : (
                            <section role="status" className="rounded-3xl border border-white/10 bg-white/5 p-5 text-sm leading-6 text-slate-300">
                                A verified standings table is not available for this competition route. Check the fixture stages and results for current competition information.
                            </section>
                        )}

                        {selectedEdition !== 'unknown' && <ServerLeagueLeaders key={`${leagueName}-${selectedEdition}-leaders`} leagueName={leagueName} edition={selectedEdition} />}

                        {/* Competition data note */}
                        <div className="bg-blue-600/10 border border-blue-500/20 rounded-2xl p-4 flex gap-3">
                            <Info className="text-blue-400 shrink-0 mt-0.5" size={16} />
                            <div>
                                <span className="text-[9px] font-black uppercase tracking-wider text-blue-400 block mb-1">Competition data</span>
                                <p className="text-slate-300 text-[11px] font-medium leading-relaxed">
                                    Match records come from the available competition feeds. A standings table appears only when a validated table snapshot is available; tournament ranking rules vary by competition and phase.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
