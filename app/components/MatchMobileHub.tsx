'use client';
import { useId, useState, useEffect, useRef } from 'react';
import { MessageCircle, BarChart2, Table } from 'lucide-react';
import FanZoneChat from '@/app/components/FanZoneChat';
import StatsLineupsTabs from '@/app/components/StatsLineupsTabs';
import MatchStandingSnippet from '@/app/components/MatchStandingSnippet';
import MOTMVoteWidget from '@/app/components/MOTMVoteWidget';
import { useMatchLive } from '@/app/providers/MatchLiveProvider';
import { isFinishedMatchStatus } from '@/lib/media/match-phase';

export default function MatchMobileHub({ matchId, espnId, dbData, playerPerformances, chatEnabled = false, chatWrites = false, communityWrites = false, turnstileSiteKey = '' }: any) {
    const [activeTab, setActiveTab] = useState<'chat' | 'stats' | 'table'>('stats');
    const liveData = useMatchLive();
    const tablistId = useId();
    const focusedTabRef = useRef<'chat' | 'stats' | 'table' | null>(null);

    const currentStatus = (liveData?.status || dbData?.status || '').toUpperCase();
    const isUniversallyFinished = isFinishedMatchStatus(currentStatus);

    useEffect(() => {
        const selectedTabUnavailable = (isUniversallyFinished && activeTab === 'table') || (!chatEnabled && activeTab === 'chat');
        if (!selectedTabUnavailable) return;

        const restoreFocusAfterTabRemoval = focusedTabRef.current === activeTab && document.hasFocus() && document.activeElement === document.body;
        setActiveTab('stats');
        if (restoreFocusAfterTabRemoval) document.getElementById(`${tablistId}-stats-tab`)?.focus();
    }, [isUniversallyFinished, activeTab, chatEnabled, tablistId]);

    const availableTabs: Array<'chat' | 'stats' | 'table'> = ['stats'];
    if (chatEnabled) availableTabs.unshift('chat');
    if (!isUniversallyFinished) availableTabs.push('table');
    const visibleTab = availableTabs.includes(activeTab) ? activeTab : 'stats';

    const tabLabel: Record<'chat' | 'stats' | 'table', string> = {
        chat: 'Live Chat',
        stats: 'Stats & XI',
        table: 'Table',
    };

    const tabId = (tab: string) => `${tablistId}-${tab}-tab`;
    const panelId = (tab: string) => `${tablistId}-${tab}-panel`;
    const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: 'chat' | 'stats' | 'table') => {
        const currentIndex = availableTabs.indexOf(tab);
        let nextIndex: number | null = null;
        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % availableTabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + availableTabs.length) % availableTabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = availableTabs.length - 1;
        if (nextIndex === null) return;

        event.preventDefault();
        const nextTab = availableTabs[nextIndex];
        setActiveTab(nextTab);
        document.getElementById(tabId(nextTab))?.focus();
    };

    return (
        <div className="w-full min-w-0 max-w-full flex flex-col bg-white shadow-md md:rounded-2xl overflow-hidden mb-4 border border-slate-200">

            <div id={tablistId} role="tablist" aria-label="Match details" aria-orientation="horizontal" className="flex overflow-x-auto scrollbar-hide border-b border-slate-200 bg-white sticky top-0 z-40 shadow-[0_2px_10px_rgba(0,0,0,0.05)]">
                {availableTabs.map((tab) => {
                    const selected = visibleTab === tab;
                    const Icon = tab === 'chat' ? MessageCircle : tab === 'stats' ? BarChart2 : Table;
                    return (
                        <button
                            key={tab}
                            id={tabId(tab)}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={panelId(tab)}
                            tabIndex={selected ? 0 : -1}
                            onFocus={() => { focusedTabRef.current = tab; }}
                            onClick={() => setActiveTab(tab)}
                            onKeyDown={(event) => onTabKeyDown(event, tab)}
                            className={`flex-1 min-w-0 py-3 px-1.5 md:px-3 text-[10px] md:text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${selected ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/30' : 'text-slate-500 hover:bg-slate-50'}`}
                        >
                            <Icon size={14} className={tab === 'chat' && selected ? 'fill-blue-100' : ''} />
                            {tabLabel[tab]}
                        </button>
                    );
                })}
            </div>

            <div className="bg-[#F0F2F5] relative min-h-[300px]">
                {availableTabs.map((tab) => {
                    const selected = visibleTab === tab;
                    return (
                        <section
                            key={tab}
                            id={panelId(tab)}
                            role="tabpanel"
                            aria-labelledby={tabId(tab)}
                            tabIndex={selected ? 0 : -1}
                            hidden={!selected}
                            onFocusCapture={() => { focusedTabRef.current = tab; }}
                            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                        >
                            {selected && tab === 'chat' && chatEnabled && (
                                <div className="p-2 md:p-4 bg-white flex flex-col h-full min-w-0 max-w-full">
                                    <MOTMVoteWidget communityWrites={communityWrites} turnstileSiteKey={turnstileSiteKey} matchId={matchId} lineups={liveData?.lineups} />
                                    <FanZoneChat communityWrites={chatWrites} turnstileSiteKey={turnstileSiteKey} matchId={matchId} espnId={espnId} />
                                </div>
                            )}

                            {selected && tab === 'stats' && <div className="p-2 md:p-4 bg-white"><StatsLineupsTabs playerPerformances={playerPerformances} communityWrites={communityWrites} turnstileSiteKey={turnstileSiteKey} matchId={matchId} dbData={dbData} /></div>}

                            {selected && tab === 'table' && !isUniversallyFinished && (
                                <div className="p-2 md:p-4 bg-white">
                                    <MatchStandingSnippet leagueName={dbData.league} homeTeam={dbData.home_team} awayTeam={dbData.away_team} />
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
