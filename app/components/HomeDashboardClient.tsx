'use client';
import { useState, useEffect, useId, type KeyboardEvent } from 'react';
import Link from "next/link";
import { ArrowRight, TrendingUp, Calendar, Info, BarChart2 } from "lucide-react";
import HeroMatchCards from '@/app/components/HeroMatchCards';
import CompactMatchRow from '@/app/components/CompactMatchRow';
import { selectLeagueHomeMatches } from '@/lib/media/home-league-matches.mjs';
import { formatInitialUtcDate } from '@/lib/media/initial-utc-date.mjs';
import { fetchLiveScoreSnapshotDeduplicated } from '@/app/utils/liveFetcher';
import { isFinishedMatchStatus, isLiveMatchStatus } from '@/lib/media/match-phase';

function buildDashboard(globalMatches: any[], featuredMatches: any[], selectedLeague: string | undefined, now: Date, utc = false) {
        const startOfLocalDay = (utc ? Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime());
        const endOfLocalDay = (utc ? Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1)-1 : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime());

        let displayPool = [];
        let fallbackMode = 'today';

        if (selectedLeague) {
            const selection=selectLeagueHomeMatches(globalMatches,selectedLeague,now,utc);
            displayPool=selection.rows;
            fallbackMode=selection.mode;
        } else {
            let localTodayMatches = globalMatches.filter(m => {
                const matchTime = new Date(m.match_date).getTime();
                const isLive = isLiveMatchStatus(m.status);
                return isLive || (matchTime >= startOfLocalDay && matchTime <= endOfLocalDay);
            });
            if (localTodayMatches.length === 0) localTodayMatches = globalMatches.slice(0, 10);

            const leagues: Record<string, any[]> = {};
            localTodayMatches.forEach(m => {
                if (!leagues[m.league]) leagues[m.league] = [];
                leagues[m.league].push(m);
            });

            const mixed: any[] = [];
            const counters: Record<string, number> = {};
            Object.keys(leagues).forEach(k => counters[k] = 0);
            let added = true;
            while (added && mixed.length < 20) {
                added = false;
                for (const league of Object.keys(leagues)) {
                    if (mixed.length >= 20) break;
                    if (counters[league] < 3 && leagues[league].length > 0) {
                        mixed.push(leagues[league].shift());
                        counters[league]++;
                        added = true;
                    }
                }
                if (!added && mixed.length < 20 && localTodayMatches.length > mixed.length) {
                    for (const league of Object.keys(leagues)) {
                        if (mixed.length >= 20) break;
                        if (leagues[league].length > 0) {
                            mixed.push(leagues[league].shift());
                            added = true;
                        }
                    }
                }
            }
            displayPool = mixed;
        }

        let computedHero: any[] = [...featuredMatches.filter(m => {
            const t = new Date(m.match_date).getTime();
            return (!selectedLeague || m.league===selectedLeague) && (m.is_admin_featured === true || (t >= startOfLocalDay && t <= endOfLocalDay));
        })];

        const todayMedia = globalMatches.filter(m => {
            const t = new Date(m.match_date).getTime();
            return t >= startOfLocalDay && t <= endOfLocalDay;
        });

        const mediaMatches = todayMedia.filter(m => m.livestream_url || m.audio_url || m.video_url);
        mediaMatches.forEach(m => { if (!computedHero.find(h => h.id === m.id) && computedHero.length < 5) computedHero.push(m); });

        if (computedHero.length < 5) {
            const bigTeams = ['Arsenal', 'Chelsea', 'Liverpool', 'Man City', 'Manchester City', 'Man United', 'Manchester United', 'Tottenham', 'Real Madrid', 'Barcelona', 'Atletico', 'Bayern', 'Dortmund', 'Leverkusen', 'Juventus', 'Inter', 'AC Milan', 'Napoli', 'PSG'];
            const activeMatches = todayMedia.filter(m => !isFinishedMatchStatus(m.status));
            const candidates = activeMatches.length > 0 ? activeMatches : todayMedia;

            const bigMatches = candidates.filter(m => { return bigTeams.some(giant => (m.home_team && m.home_team.toLowerCase().includes(giant.toLowerCase())) || (m.away_team && m.away_team.toLowerCase().includes(giant.toLowerCase()))); });
            bigMatches.forEach(m => { if (!computedHero.find(h => h.id === m.id) && computedHero.length < 5) computedHero.push(m); });
            candidates.forEach(m => { if (!computedHero.find(h => h.id === m.id) && computedHero.length < 5) computedHero.push(m); });
        }

        if (computedHero.length === 0) computedHero = todayMedia.slice(0, 5);
        computedHero = computedHero.slice(0, 5);

        let remainingMatches = selectedLeague ? displayPool : displayPool.filter(m => !computedHero.some(h => h.id === m.id));

        if (remainingMatches.length === 0 && displayPool.length > 0) {
            remainingMatches = displayPool;
        }

        const grouped: Record<string, any[]> = {};
        remainingMatches.forEach(m => {
            const dateLabel = utc ? formatInitialUtcDate(m.match_date, selectedLeague&&fallbackMode!=='today'?'group-year':'group-short') : new Date(m.match_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(selectedLeague&&fallbackMode!=='today'?{year:'numeric'}:{}) });
            const dateKey=selectedLeague&&fallbackMode!=='today'?(isFinishedMatchStatus(m.status)?'Recent results · ':'Upcoming fixtures · ')+dateLabel:dateLabel;
            if (!grouped[dateKey]) grouped[dateKey] = [];
            grouped[dateKey].push(m);
        });

        return { heroMatches: computedHero, groupedMatches: grouped, fallbackMode };
}


export default function HomeDashboardClient({
    globalMatches, featuredMatches, selectedLeague, initialNow, matchDataUnavailable = false, headlinesNode, installBannerNode, latestNewsNode, miniStandingsNode, competitionInsightsNode, dailyBriefingNode, matchdayGuideNode
}: {
    globalMatches: any[], featuredMatches: any[], selectedLeague?: string, initialNow: string,
    matchDataUnavailable?: boolean,
    headlinesNode: React.ReactNode, installBannerNode: React.ReactNode, latestNewsNode: React.ReactNode, miniStandingsNode: React.ReactNode, competitionInsightsNode: React.ReactNode, dailyBriefingNode?: React.ReactNode, matchdayGuideNode?: React.ReactNode
}) {
    const [localData, setLocalData] = useState<any>(() => buildDashboard(globalMatches, featuredMatches, selectedLeague, new Date(initialNow), true));
    const [leagueTab, setLeagueTab] = useState<'matches'|'table'>('matches');
    const leagueTabsId = useId();
    const matchCenterHeadingId = useId();
    const matchesTabId = `${leagueTabsId}-matches`;
    const standingsTabId = `${leagueTabsId}-standings`;
    const matchesPanelId = `${leagueTabsId}-matches-panel`;
    const standingsPanelId = `${leagueTabsId}-standings-panel`;

    const handleLeagueTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        const tabs = ['matches', 'table'] as const;
        const currentIndex = tabs.indexOf(leagueTab);
        const nextTab = event.key === 'Home'
            ? tabs[0]
            : event.key === 'End'
                ? tabs[tabs.length - 1]
                : event.key === 'ArrowRight'
                    ? tabs[(currentIndex + 1) % tabs.length]
                    : event.key === 'ArrowLeft'
                        ? tabs[(currentIndex + tabs.length - 1) % tabs.length]
                        : null;
        if (!nextTab) return;
        event.preventDefault();
        setLeagueTab(nextTab);
        document.getElementById(nextTab === 'matches' ? matchesTabId : standingsTabId)?.focus();
    };

    useEffect(() => { setLeagueTab('matches'); }, [selectedLeague]);

    useEffect(() => {
        setLocalData(buildDashboard(globalMatches, featuredMatches, selectedLeague, new Date()));
    }, [globalMatches, featuredMatches, selectedLeague]);

    // One slow canonical-row check for the home page. It detects a kickoff
    // transition, then the existing live widgets join the shared ESPN room.
    // The browser never performs a per-fixture or per-viewer ESPN poll here.
    const statusCheckRows = localData ? [
        ...localData.heroMatches,
        ...Object.values(localData.groupedMatches).flat(),
    ].filter((match: any) => {
        const status = match.status;
        const kickoff = new Date(match.match_date).getTime();
        return match.id && Number.isFinite(kickoff) &&
            !isLiveMatchStatus(status) && !isFinishedMatchStatus(status) &&
            !['POSTPONED', 'CANCELLED', 'CANCELED'].includes(String(status || '').trim().toUpperCase()) &&
            kickoff >= Date.now() - 3 * 60 * 60 * 1000 &&
            kickoff <= Date.now() + 48 * 60 * 60 * 1000;
    }) : [];
    const statusCheckKey = Array.from(new Map(statusCheckRows.map((match: any) => [
        String(match.id), `${match.id}:${match.match_date}`,
    ])).values()).sort().join('|');

    useEffect(() => {
        if (!statusCheckKey) return;
        const watchedIds = new Set(statusCheckRows.map((match: any) => String(match.id)));
        const kickoffs = statusCheckRows.map((match: any) => new Date(match.match_date).getTime());
        const leadMs = 2 * 60 * 60 * 1000;
        let interval: number | null = null;
        let startTimer: number | null = null;
        let inFlight = false;

        const refresh = async () => {
            if (document.hidden || inFlight) return;
            inFlight = true;
            try {
                const snapshot = await fetchLiveScoreSnapshotDeduplicated();
                if (!Array.isArray(snapshot?.matches)) return;
                const updates = new Map<string, any>(snapshot.matches
                    .filter((match: any) => match?.id && watchedIds.has(String(match.id)))
                    .map((match: any) => [String(match.id), match]));
                setLocalData((previous: any) => {
                    if (!previous) return previous;
                    let changed = false;
                    const merge = (match: any) => {
                        const update = updates.get(String(match.id));
                        if (!update || (match.status === update.status && match.home_score === update.home_score &&
                            match.away_score === update.away_score && (!update.home_logo || match.home_logo===update.home_logo) && (!update.away_logo || match.away_logo===update.away_logo))) return match;
                        changed = true;
                        return { ...match, status: update.status, home_score: update.home_score,
                            away_score: update.away_score, home_logo: update.home_logo || match.home_logo, away_logo: update.away_logo || match.away_logo, source_updated_at: update.source_updated_at,
                            updated_at: update.updated_at };
                    };
                    const heroMatches = previous.heroMatches.map(merge);
                    const groupedMatches = Object.fromEntries(Object.entries(previous.groupedMatches)
                        .map(([date, matches]: [string, any]) => [date, matches.map(merge)]));
                    return changed ? { ...previous, heroMatches, groupedMatches } : previous;
                });
            } catch {
                // Keep the last rendered match state and retry at the next minute.
            } finally {
                inFlight = false;
            }
        };

        const startPolling = () => {
            if (document.hidden || interval !== null) return;
            void refresh();
            interval = window.setInterval(() => void refresh(), 60_000);
        };
        const startIfNearKickoff = () => {
            const now = Date.now();
            if (kickoffs.some(kickoff => kickoff <= now + leadMs)) {
                if (startTimer !== null) window.clearTimeout(startTimer);
                startTimer = null;
                startPolling();
            } else if (startTimer === null) {
                const nextStart = Math.min(...kickoffs) - leadMs;
                startTimer = window.setTimeout(() => {
                    startTimer = null;
                    startPolling();
                }, Math.max(1_000, nextStart - now));
            }
        };
        startIfNearKickoff();

        const onVisibilityChange = () => {
            if (document.hidden) {
                if (interval !== null) window.clearInterval(interval);
                interval = null;
                if (startTimer !== null) window.clearTimeout(startTimer);
                startTimer = null;
            } else {
                startIfNearKickoff();
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            if (interval !== null) window.clearInterval(interval);
            if (startTimer !== null) window.clearTimeout(startTimer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
        // Keyed by the tracked fixture identities, not their live score values.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusCheckKey]);


    return (
        <>
            {!selectedLeague && localData.heroMatches.length > 0 && <HeroMatchCards heroMatches={localData.heroMatches} />}

            <div className="fs-newsroom-grid mx-auto max-w-7xl px-3 sm:px-5 py-5">
                <div className="min-w-0">{headlinesNode}</div>
                <div className="min-w-0 fs-newsroom-rail">{latestNewsNode}</div>
            </div>
            {dailyBriefingNode && <div className="mx-auto max-w-7xl px-3 pb-5 sm:px-5">{dailyBriefingNode}</div>}
            <div className="mx-auto max-w-7xl px-3 sm:px-5">{installBannerNode}</div>

            <section className="mt-6 max-w-7xl mx-auto" aria-labelledby={matchCenterHeadingId}>
                <div className="px-4 flex justify-between items-center mb-3">
                    <h3 id={matchCenterHeadingId} className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2"><TrendingUp aria-hidden="true" className="text-red-600" size={14}/> Match center</h3>
                    <Link href="/matches" className="text-[10px] font-black bg-[#0a1428] text-white px-4 py-2 rounded-lg flex items-center gap-1 shadow-md active:scale-95 transition hover:bg-slate-900">
                        All Fixtures <ArrowRight size={10} />
                    </Link>
                </div>

                <nav aria-label="Match center leagues" className="bg-white border-y border-slate-200 sticky top-0 z-30 overflow-x-auto scrollbar-hide py-2 shadow-sm mb-3">
                    <div className="flex px-3 space-x-2 min-w-max">
                        <Link href="/" scroll={false} aria-current={!selectedLeague ? 'page' : undefined} className={`px-4 py-1.5 rounded-full min-h-10 inline-flex items-center text-xs font-semibold transition-all motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${!selectedLeague ? 'bg-[#0a1428] text-white shadow-md' : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'}`}>All Football</Link>
                        {['Premier League', 'La Liga', 'Bundesliga', 'Serie A', 'Champions League'].map((league) => (
                            <Link key={league} href={`/?league=${league}`} scroll={false} aria-current={selectedLeague === league ? 'page' : undefined} className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wide transition-all motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${selectedLeague === league ? 'bg-[#0a1428] text-white shadow-md' : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'}`}>{league === 'Premier League' ? 'EPL' : league}</Link>
                        ))}
                    </div>
                </nav>

                {selectedLeague && (
                    <div role="tablist" aria-label={`${selectedLeague} match center`} className="mx-3 mb-4 bg-slate-100 p-1 rounded-lg flex shadow-inner">
                        <button id={matchesTabId} type="button" role="tab" aria-selected={leagueTab === 'matches'} aria-controls={matchesPanelId} tabIndex={leagueTab === 'matches' ? 0 : -1} onKeyDown={handleLeagueTabKeyDown} onClick={() => setLeagueTab('matches')} className={`flex-1 py-1.5 min-h-10 text-xs font-semibold rounded-md transition-all motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${leagueTab === 'matches' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'}`}>Matches</button>
                        <button id={standingsTabId} type="button" role="tab" aria-selected={leagueTab === 'table'} aria-controls={standingsPanelId} tabIndex={leagueTab === 'table' ? 0 : -1} onKeyDown={handleLeagueTabKeyDown} onClick={() => setLeagueTab('table')} className={`flex-1 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-md transition-all motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 flex items-center justify-center gap-1 ${leagueTab === 'table' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'}`}><BarChart2 aria-hidden="true" size={12}/> Standings</button>
                    </div>
                )}

                <div className="px-2 md:px-4 py-0 flex flex-col lg:flex-row gap-4 mt-2">
                    <div className="flex-1 space-y-3">
                        <div id={selectedLeague ? matchesPanelId : undefined} role={selectedLeague ? 'tabpanel' : undefined} aria-labelledby={selectedLeague ? matchesTabId : undefined} tabIndex={selectedLeague ? 0 : undefined} hidden={Boolean(selectedLeague && leagueTab !== 'matches')}>
                            {(!selectedLeague || leagueTab === 'matches') && (
                            <>
                                {selectedLeague && ['both','upcoming','results'].includes(localData.fallbackMode) && (
                                    <div className="mb-3 bg-amber-50 border border-amber-200 rounded-lg p-2.5 shadow-sm">
                                        <p className="text-[10px] text-amber-800 font-bold flex items-center gap-1.5"><Info size={14} className="text-amber-600" /> {localData.fallbackMode==='both'?'No matches today. Upcoming fixtures and recent results.':localData.fallbackMode==='upcoming'?'No matches today. Upcoming fixtures.':'No matches today. Recent results.'}</p>
                                    </div>
                                )}

                                {Object.keys(localData.groupedMatches).length > 0 ? (
                                    <>
                                    {Object.keys(localData.groupedMatches).map((dateKey) => (
                                        <div key={dateKey} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden mb-3">
                                            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center gap-2">
                                                <Calendar size={10} className="text-slate-400"/>
                                                <span className="text-[9px] font-black text-slate-600 uppercase tracking-wider">{dateKey}</span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 bg-[#f8fafc]">
                                                {localData.groupedMatches[dateKey].map((match: any) => (
                                                    <div key={match.id}>
                                                        <CompactMatchRow match={match} disablePolling={false} showLeague={!selectedLeague} />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                    <Link href="/matches" className="block w-full text-center bg-white border border-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-widest py-3 rounded-lg hover:bg-slate-50 hover:text-blue-600 transition shadow-sm mb-4">
                                        View Full Fixtures <ArrowRight size={12} className="inline ml-1 -mt-0.5" />
                                    </Link>
                                    </>
                                ) : matchDataUnavailable ? (
                                    <div role="status" className="text-center py-10 px-4 bg-white rounded-xl border border-dashed border-amber-300 shadow-sm">
                                        <Calendar size={24} aria-hidden="true" className="mx-auto mb-2 text-amber-500"/>
                                        <p className="text-xs font-black text-slate-700 mb-1">Fixture data could not be loaded right now</p>
                                        <p className="text-[10px] text-slate-500">Refresh the page to try again.</p>
                                    </div>
                                ) : (
                                    <div className="text-center py-10 px-4 bg-white rounded-xl border border-dashed border-slate-300 shadow-sm">
                                        <Calendar size={24} className="mx-auto mb-2 text-slate-300"/>
                                        <p className="text-xs font-black text-slate-700 mb-1">No fixtures available right now</p>
                                        <p className="text-[10px] text-slate-500">Check back for the latest fixtures.</p>
                                    </div>
                                )}
                            </>
                            )}
                        </div>
                        <div id={selectedLeague ? standingsPanelId : undefined} role={selectedLeague ? 'tabpanel' : undefined} aria-labelledby={selectedLeague ? standingsTabId : undefined} tabIndex={selectedLeague ? 0 : undefined} hidden={!selectedLeague || leagueTab !== 'table'}>
                            {selectedLeague && leagueTab === 'table' && <div className="w-full motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">{miniStandingsNode}</div>}
                        </div>
                    </div>
                </div>
            </section>
            {matchdayGuideNode && <div className="mx-auto max-w-7xl px-3 sm:px-5 pt-5">{matchdayGuideNode}</div>}
            <div className="mx-auto max-w-7xl px-3 sm:px-5 py-6">{competitionInsightsNode}</div>

        </>
    );
}
