Warning: truncated output (original token count: 9605)
Total output lines: 583

'use client';
import { useState, useMemo, useRef, useEffect } from 'react';
import { ChevronDown, Search, X, Calendar as CalendarIcon, Trophy, CheckCircle, BarChart2, RefreshCcw, LayoutGrid, Clock, History as HistoryIcon } from 'lucide-react';
import Link from 'next/link';
import CompactMatchRow from '@/app/components/CompactMatchRow';
import { fetchLiveScoreSnapshotDeduplicated, subscribeLiveMatch } from '@/app/utils/liveFetcher';
import { isFinishedMatchStatus, isLiveMatchStatus } from '@/lib/media/match-phase';

const PRIORITY_LEAGUES = ['Premier League', 'La Liga', 'Bundesliga', 'Serie A', 'Ligue 1', 'Champions League'];
const STATUS_CHECK_LEAD_MS = 2 * 60 * 60 * 1000;
const STATUS_CHECK_GRACE_MS = 3 * 60 * 60 * 1000;

const getLocalYMD = (dateInput: string | Date | number) => {
    const d = new Date(dateInput);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function MatchesClientView({ initialMatches, teamFilter, teamFormArray }: { initialMatches: any[], teamFilter?: string | null, teamFormArray?: string[] }) {
    const [liveMatches, setLiveMatches] = useState(initialMatches);
    const [selectedLeague, setSelectedLeague] = useState<string>('All'); 
    const [activeTab, setActiveTab] = useState<'fixtures' | 'results'>('fixtures');
    const [visibleCount, setVisibleCount] = useState(15);
    const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
    
    // 🟢 LAZY LOADING STATES
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [dbDepleted, setDbDepleted] = useState({ fixtures: false, results: false });

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => setIsMounted(true), []);

    const getSmartDate = (matches: any[]) => {
        const todayStr = getLocalYMD(new Date());
        const matchesByDate = new Set(matches.map(m => getLocalYMD(m.match_date)));
        
        if (matchesByDate.has(todayStr) || matchesByDate.size === 0) return todayStr;

        const availableDates = Array.from(matchesByDate).sort();
        const todayTime = new Date(todayStr).getTime();
        
        let closestDate = availableDates[0];
        let smallestDiff = Infinity;

        availableDates.forEach(d => {
            const diff = new Date(d).getTime() - todayTime;
            if (diff >= 0 && diff < smallestDiff) {
                smallestDiff = diff;
                closestDate = d;
            }
        });
        return closestDate;
    };

    const [selectedDate, setSelectedDate] = useState(() => getSmartDate(initialMatches));

    const prevFilterRef = useRef(teamFilter);
    useEffect(() => {
        setLiveMatches(initialMatches);
        if (teamFilter !== prevFilterRef.current) {
            setVisibleCount(15);
            setDbDepleted({ fixtures: false, results: false });
            if (!teamFilter) {
                setSelectedLeague('All');
                setSelectedDate(getSmartDate(initialMatches));
            }
            prevFilterRef.current = teamFilter;
        }
    }, [initialMatches, teamFilter]);

    useEffect(() => {
        if (selectedLeague === 'All' && !teamFilter && isMounted) {
            const timer = setTimeout(() => {
                if (scrollContainerRef.current) {
                    const activeBtn = scrollContainerRef.current.querySelector('.active-date-btn') as HTMLElement;
                    if (activeBtn) {
                        activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                    }
                }
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [selectedDate, selectedLeague, teamFilter, isMounted]);

    const dateStrip = useMemo(() => {
        const dates = [];
        for (let i = -7; i <= 7; i++) {
            const d = new Date();
            d.setDate(d.getDate() + i);
            const val = getLocalYMD(d); 
            
            let label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).toUpperCase();
            let subLabel = '';
            if (i === 0) { label = 'TODAY'; subLabel = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
            else if (i === -1) { label = 'YEST'; subLabel = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
            else if (i === 1) { label = 'TOM'; subLabel = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
            else { const parts = label.split(' '); label = parts[0]; subLabel = parts[1] + ' ' + d.toLocaleDateString('en-GB', { month: 'short' }); }
            dates.push({ label, subLabel, val });
        }
        return dates;
    }, []);

    const allLeagues = useMemo(() => {
        const unique = Array.from(new Set(initialMatches.map(m => m.league))).sort();
        const priority = PRIORITY_LEAGUES.filter(l => unique.includes(l));
        const others = unique.filter(l => !PRIORITY_LEAGUES.includes(l));
        return [...priority, ...others];
    }, [initialMatches]);

    let matchesInView = liveMatches;
    if (teamFilter) {
        const teamFixtures = liveMatches.filter(m => !isFinishedMatchStatus(m.status))
            .sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime());
        const teamResults = liveMatches.filter(m => isFinishedMatchStatus(m.status))
            .sort((a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime());
        matchesInView = (activeTab === 'fixtures' ? teamFixtures : teamResults).slice(0, visibleCount);
    } else if (selectedLeague !== 'All') {
        const leagueMatches = liveMatches.filter(m => m.league === selectedLeague);
        const fixtures = leagueMatches.filter(m => !isFinishedMatchStatus(m.status))
            .sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime());
        const results = leagueMatches.filter(m => isFinishedMatchStatus(m.status))
            .sort((a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime());
        matchesInView = (activeTab === 'fixtures' ? fixtures : results).slice(0, visibleCount);
    } else {
        matchesInView = liveMatches.filter(m => getLocalYMD(m.match_date) === selectedDate && !collapsedLeagues[m.league]);
    }
    const activeMatches = matchesInView.filter(m =>
        isLiveMatchStatus(m.status) &&
        m.id && m.espn_id,
    );
    const activeMatchSubscriptionKey = activeMatches.map(m => `${m.id}:${m.espn_id}`).sort().join('|');

    useEffect(() => {
        const unsubscribe = activeMatches.map(match => subscribeLiveMatch(match.id, match.espn_id, data => {
            if (!data || data.stale === true) return;
            setLiveMatches(previous => {
                let changed = false;
                const next = previous.map(item => {
                    if (item.id !== match.id || (item.status === data.status && item.home_score === data.home_score &&
                        item.away_score === data.away_score && item.displayClock === data.displayClock)) return item;
                    changed = true;
                    return { ...item, status: data.status, home_score: data.home_score, away_score: data.away_score, displayClock: data.displayClock };
                });
                return changed ? next : previous;
            });
        }));
        return () => unsubscribe.forEach(stop => stop());
        // Identity key contains all values used to create this subscription set.
        // Score and clock updates do not reconnect the rooms.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeMatchSubscriptionKey]);

    const statusCheckMatches = activeTab === 'fixtures' ? matchesInView.filter(match => {
        const status = match.status;
        const kickoff = new Date(match.match_date).getTime();
        const now = Date.now();
        return match.id && Number.isFinite(kickoff) && !isLiveMatchStatus(status) &&
            !isFinishedMatchStatus(status) && !['POSTPONED', 'CANCELLED', 'CANCELED'].includes(String(status || '').trim().toUpperCase()) &&
            kickoff >= now - STATUS_CHECK_GRACE_MS && kickoff <= now + 48 * 60 * 60 * 1000;
    }) : [];
    const statusCheckKey = statusCheckMatches.map(match => `${match.id}:${match.match_date}`).sort().join('|');

    useEffect(() => {
        if (!statusCheckMatches.length) return;
        const matchesById = new Set(statusCheckMatches.map(match => String(match.id)));
        let timer: number | null = null;
        let startTimer: number | null = null;
        let inFlight = false;

        const refreshStatuses = async () => {
            if (document.hidden || inFlight) return;
            inFlight = true;
            try {
                const payload = await fetchLiveScoreSnapshotDeduplicated();
                if (!Array.isArray(payload?.matches)) return;
                const updates = new Map<string, any>(payload.matches
                    .filter((match: any) => match?.id && matchesById.has(String(match.id)))
                    .map((match: any) => [String(match.id), match]));
                setLiveMatches(previous => {
                    let changed = false;
                    const next = previous.map(match => {
                        const update = updates.get(String(match.id));
                        if (!update || (match.status === update.status && match.home_score === update.home_score &&
                            match.away_score === update.away_score)) return match;
                        changed = true;
                        return { ...match, status: update.status, home_score: update.home_score,
                            away_score: update.away_score, source_updated_at: update.source_updated_at,
                            updated_at: update.updated_at };
                    });
                    return changed ? next : previous;
                });
            } catch {
                // Keep the current fixtures and retry on the next slow status check.
            } finally {
                inFlight = false;
            }
        };

        const startPolling = () => {
            if (document.hidden || timer !== null) return;
            void refreshStatuses();
            timer = window.setInterval(() => void refreshStatuses(), 60_000);
        };
        const now = Date.now();
        const kickoffs = statusCheckMatches.map(match => new Date(match.match_date).getTime());
        const hasNearKickoff = kickoffs.some(kickoff => kickoff <= now + STATUS_CHECK_LEAD_MS);
        if (hasNearKickoff) startPolling();
        else {
            const nextStart = Math.min(...kickoffs) - STATUS_CHECK_LEAD_MS;
            startTimer = window.setTimeout(startPolling, Math.max(1_000, nextStart - now));
        }

        const onVisibilityChange = () => {
            if (document.hidden) {
                if (timer !== null) window.clearInterval(timer);
                timer = null;
            } else if (kickoffs.some(kickoff => kickoff <= Date.now() + STATUS_CHECK_LEAD_MS)) {
                if (startTimer !== null) window.clearTimeout(startTimer);
                startTimer = null;
                startPolling();
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            if (timer !== null) window.clearInterval(timer);
            if (startTimer !== null) window.clearTimeout(startTimer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
        // Keep one batch status reader for the current visible fixture set.
        // Live score updates switch to per-match WebSocket rooms above.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusCheckKey]);

    const handleLeagueSelect = (league: s…3605 tokens truncated…                                       <CompactMatchRow key={match.id} match={match} disablePolling={true} />
                                        ))}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {showLoadMoreButton && (
                        <div className="p-4 border-t border-slate-200 bg-slate-50">
                            <button onClick={() => handleLoadMore(activeList)} disabled={isLoadingMore} className="w-full bg-white border border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 text-slate-600 font-black text-[10px] md:text-xs uppercase tracking-widest py-3 md:py-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50">
                                <RefreshCcw size={14} className={`text-blue-500 ${isLoadingMore ? 'animate-spin' : ''}`} /> 
                                {isLoadingMore ? 'Fetching Data...' : `Load More ${activeTab === 'fixtures' ? 'Fixtures' : 'Results'}`}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderTeamView = () => {
        const fixtures = liveMatches.filter(m => !isFinishedMatchStatus(m.status)).sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime());
        const results = liveMatches.filter(m => isFinishedMatchStatus(m.status)).sort((a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime());
        
        const activeList = activeTab === 'fixtures' ? fixtures : results;
        const displayMatches = activeList.slice(0, visibleCount);
        const hasMore = visibleCount < activeList.length;

        const groupedData: Record<string, any[]> = {};
        displayMatches.forEach(m => {
            const dateKey = new Date(m.match_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
            if (!groupedData[dateKey]) groupedData[dateKey] = [];
            groupedData[dateKey].push(m);
        });

        return (
            <div className="w-full p-2 md:p-4 max-w-4xl mx-auto min-h-[600px]">
                <div className="bg-gradient-to-r from-blue-600 to-blue-800 rounded-xl p-4 shadow-md flex items-center justify-between text-white mb-4">
                    <div>
                        <div className="flex items-center gap-2 mb-1.5">
                            <Search size={16} className="text-blue-200" />
                            <span className="text-xs font-black uppercase tracking-widest">Team: {teamFilter}</span>
                        </div>
                        {teamFormArray && teamFormArray.length > 0 && (
                            <div className="flex items-center gap-1">
                                <span className="text-[8px] uppercase tracking-widest font-bold text-blue-200 mr-1">Form:</span>
                                {teamFormArray.map((res, i) => (
                                    <span key={i} className={`w-3.5 h-3.5 flex items-center justify-center text-[7px] font-black text-white rounded-sm shadow-sm border border-black/10 ${res === 'W' ? 'bg-green-500' : res === 'L' ? 'bg-red-500' : 'bg-slate-400'}`}>{res}</span>
                                ))}
                            </div>
                        )}
                    </div>
                    <Link href="/matches" aria-label="Clear team filter" className="bg-white/20 hover:bg-white/30 p-1.5 rounded-full backdrop-blur-sm transition"><X size={16} aria-hidden="true" /></Link>
                </div>
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6 flex flex-col">
                    <div role="tablist" aria-label={`${teamFilter} matches`} className="flex px-2 md:px-4 gap-2 py-3 bg-slate-50 border-b border-slate-200">
                        <button id="fixtures-tab" role="tab" aria-selected={activeTab === 'fixtures'} aria-controls="fixtures-panel" tabIndex={activeTab === 'fixtures' ? 0 : -1} data-match-tab="fixtures" onKeyDown={handleMatchTabKeyDown} onClick={() => selectMatchTab('fixtures')} className={`flex-1 py-2 text-[10px] md:text-xs font-black uppercase tracking-widest rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${activeTab === 'fixtures' ? 'bg-white shadow-sm text-blue-600 border border-slate-200' : 'text-slate-500 hover:bg-slate-100 border border-transparent'}`}>
                            <CalendarIcon size={14} /> Fixtures <span className={`px-1.5 rounded-full text-[9px] ${activeTab === 'fixtures' ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-500'}`}>{fixtures.length}</span>
                        </button>
                        <button id="results-tab" role="tab" aria-selected={activeTab === 'results'} aria-controls="results-panel" tabIndex={activeTab === 'results' ? 0 : -1} data-match-tab="results" onKeyDown={handleMatchTabKeyDown} onClick={() => selectMatchTab('results')} className={`flex-1 py-2 text-[10px] md:text-xs font-black uppercase tracking-widest rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${activeTab === 'results' ? 'bg-white shadow-sm text-blue-600 border border-slate-200' : 'text-slate-500 hover:bg-slate-100 border border-transparent'}`}>
                            <CheckCircle size={14} /> Results <span className={`px-1.5 rounded-full text-[9px] ${activeTab === 'results' ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-500'}`}>{results.length}</span>
                        </button>
                    </div>
                    <div id={`${activeTab}-panel`} role="tabpanel" aria-labelledby={`${activeTab}-tab`} tabIndex={0} className="divide-y divide-slate-50 min-h-[200px] bg-slate-50/30 focus:outline-none">
                        {displayMatches.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                                <HistoryIcon size={32} className="mb-2 opacity-30"/>
                                <p className="text-xs font-bold uppercase tracking-widest text-slate-500">No {activeTab} found.</p>
                            </div>
                        ) : (
                            Object.keys(groupedData).map((dateKey) => (
                                <div key={dateKey}>
                                    <div className="bg-slate-100/80 backdrop-blur-sm px-4 py-1.5 border-b border-slate-50 sticky top-[52px] md:top-[60px] z-10 flex items-center gap-1.5">
                                        <Clock size={12} className="text-slate-400"/>
                                        <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">{dateKey}</span>
                                    </div>
                                    <div className="flex flex-col bg-white">
                                        {groupedData[dateKey].map((match) => (
                                            <CompactMatchRow key={match.id} match={match} disablePolling={true} showLeague={true} />
                                        ))}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                    {hasMore && (
                        <div className="p-4 border-t border-slate-200 bg-slate-50">
                            <button onClick={() => setVisibleCount(prev => prev + 15)} className="w-full bg-white border border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 text-slate-600 font-black text-[10px] md:text-xs uppercase tracking-widest py-3 md:py-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2">
                                <RefreshCcw size={14} className="text-blue-500" /> Load {Math.min(15, activeList.length - visibleCount)} More
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    if (!isMounted) return <div className="min-h-screen bg-[#F0F2F5]"></div>;

    return (
        <div className="flex flex-col md:flex-row max-w-[1400px] mx-auto items-start w-full relative" suppressHydrationWarning>
            <aside className="hidden md:flex flex-col w-[260px] lg:w-[280px] shrink-0 sticky top-[60px] h-[calc(100vh-60px)] overflow-y-auto border-r border-slate-200 bg-white shadow-[5px_0_15px_rgba(0,0,0,0.02)] z-30">
                <div className="p-4 border-b border-slate-100 bg-slate-50">
                    <h3 className="font-black uppercase tracking-widest text-xs text-slate-500 flex items-center gap-2 mb-3"><LayoutGrid size={14} className="text-blue-500"/> Navigation</h3>
                    <div className="space-y-2">
                        <button onClick={() => handleLeagueSelect('All')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${selectedLeague === 'All' && !teamFilter ? 'bg-blue-600 text-white shadow-md' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
                            <CalendarIcon size={14} /> All Matches
                        </button>
                    </div>
                </div>
                <div className="p-4">
                    <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-700 mb-3 pl-1">Competitions</h4>
                    <div className="space-y-1">
                        {allLeagues.map(league => (
                            <button key={league} onClick={() => handleLeagueSelect(league)} className={`w-full flex items-center text-left gap-3 px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors ${selectedLeague === league && !teamFilter ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'text-slate-600 hover:bg-slate-50 border border-transparent'}`}>
                                <Trophy size={12} className={selectedLeague === league && !teamFilter ? 'text-blue-500' : 'text-slate-400'} />
                                <span className="truncate">{league}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </aside>

            <div className="md:hidden w-full bg-white border-b border-slate-200 sticky top-[52px] z-40 shadow-sm overflow-x-auto scrollbar-hide py-1.5">
                <div className="flex px-2 space-x-1.5 min-w-max items-center">
                    <button onClick={() => handleLeagueSelect('All')} className={`px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest transition-all border ${selectedLeague === 'All' && !teamFilter ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>All Matches</button>
                    <div className="w-[1px] h-5 bg-slate-200 mx-0.5"></div>
                    {allLeagues.map((league) => (
                        <button key={league} onClick={() => handleLeagueSelect(league)} className={`px-3 py-1.5 rounded-full text-[9px] font-bold uppercase tracking-wide transition-all border ${selectedLeague === league && !teamFilter ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>{league === 'Premier League' ? 'EPL' : league}</button>
                    ))}
                </div>
            </div>

            <main className="flex-1 w-full min-w-0 bg-[#F0F2F5]">
                {teamFilter ? renderTeamView() :
                 selectedLeague === 'All' ? renderCalendarView() : 
                 renderLeagueView()}
            </main>
        </div>
    );
}
