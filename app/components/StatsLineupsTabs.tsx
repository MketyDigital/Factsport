'use client';
import { useId, useState } from 'react';
import { BarChart2, Users } from 'lucide-react';
import PitchLineup from './PitchLineup';
import VisualStatCompare from './VisualStatCompare';
import MatchTimeline from './MatchTimeline';
import PlayerRatingsWidget from './PlayerRatingsWidget';
import { useMatchLive } from '@/app/providers/MatchLiveProvider';

export default function StatsLineupsTabs({ matchId, dbData, communityWrites = false, turnstileSiteKey = '' }: { matchId: string, dbData?: any, communityWrites?: boolean, turnstileSiteKey?: string }) {
  const [activeTab, setActiveTab] = useState<'stats' | 'lineups'>('stats');
  const tablistId = useId();

  const liveData = useMatchLive();

  const stats = liveData?.stats || dbData?.stats || { home: {}, away: {} };
  const liveLineups = liveData?.lineups;
  const lineups = liveLineups?.home?.length || liveLineups?.away?.length ? liveLineups : dbData?.lineups || { home: [], away: [], formations: { home: null, away: null } };
  const events = liveData?.match_events || liveData?.events || [];

  const getSafeShots = (teamStats: any): number | null => {
    if (!teamStats) return null;
    const direct = teamStats.shots;
    if (direct !== null && direct !== undefined && /^\d+$/.test(String(direct).trim())) {
      return Number(direct);
    }
    const on = teamStats.shotsOnTarget ?? teamStats.shots_on_target;
    const off = teamStats.shotsOffTarget ?? teamStats.shots_off_target;
    if (on === null || on === undefined || off === null || off === undefined) return null;
    if (!/^\d+$/.test(String(on).trim()) || !/^\d+$/.test(String(off).trim())) return null;
    return Number(on) + Number(off);
  };

  const homeShotsOn = stats?.home?.shotsOnTarget ?? stats?.home?.shots_on_target;
  const awayShotsOn = stats?.away?.shotsOnTarget ?? stats?.away?.shots_on_target;
  const showTargetStats = homeShotsOn != null || awayShotsOn != null;
  const hasStats = [stats?.home?.possession, stats?.away?.possession,
    stats?.home?.corners, stats?.away?.corners,
    getSafeShots(stats?.home), getSafeShots(stats?.away)].some(value => value !== null && value !== undefined);
  const homeTeam = dbData?.home_team || 'Home';
  const awayTeam = dbData?.away_team || 'Away';
  const tabId = (tab: 'stats' | 'lineups') => `${tablistId}-${tab}-tab`;
  const panelId = (tab: 'stats' | 'lineups') => `${tablistId}-${tab}-panel`;
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: 'stats' | 'lineups') => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nextTab = event.key === 'Home' ? 'stats'
      : event.key === 'End' ? 'lineups'
      : event.key === 'ArrowRight' ? (tab === 'stats' ? 'lineups' : 'stats')
      : (tab === 'stats' ? 'lineups' : 'stats');
    setActiveTab(nextTab);
    document.getElementById(tabId(nextTab))?.focus();
  };
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full flex flex-col mt-4">
      <div id={tablistId} role="tablist" aria-label="Match statistics and lineups" aria-orientation="horizontal" className="flex border-b border-slate-200 bg-slate-50">
        <button id={tabId('stats')} type="button" role="tab" aria-selected={activeTab === 'stats'} aria-controls={panelId('stats')} tabIndex={activeTab === 'stats' ? 0 : -1} onKeyDown={event => onTabKeyDown(event, 'stats')} onClick={() => setActiveTab('stats')} className={`flex-1 py-3 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${activeTab === 'stats' ? 'text-blue-600 bg-white border-b-2 border-blue-600' : 'text-slate-700 hover:text-slate-900'}`}>
            <BarChart2 size={14} /> Match Stats
        </button>
        <button id={tabId('lineups')} type="button" role="tab" aria-selected={activeTab === 'lineups'} aria-controls={panelId('lineups')} tabIndex={activeTab === 'lineups' ? 0 : -1} onKeyDown={event => onTabKeyDown(event, 'lineups')} onClick={() => setActiveTab('lineups')} className={`flex-1 py-3 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${activeTab === 'lineups' ? 'text-blue-600 bg-white border-b-2 border-blue-600' : 'text-slate-700 hover:text-slate-900'}`}>
            <Users size={14} /> Starting XI
        </button>
      </div>

      <div id={panelId('stats')} role="tabpanel" aria-labelledby={tabId('stats')} hidden={activeTab !== 'stats'} tabIndex={activeTab === 'stats' ? 0 : -1} className="p-4 min-h-[250px] bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
        {activeTab === 'stats' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {!hasStats ? <div className="text-center py-10"><p className="text-xs font-bold tracking-widest uppercase text-slate-700">Stats updating...</p></div> : <>
                    <VisualStatCompare label="Possession" home={stats?.home?.possession} away={stats?.away?.possession} homeTeam={homeTeam} awayTeam={awayTeam} />
                    <VisualStatCompare label="Total Shots" home={getSafeShots(stats?.home)} away={getSafeShots(stats?.away)} homeTeam={homeTeam} awayTeam={awayTeam} />
                    {showTargetStats && <VisualStatCompare label="Shots on Target" home={homeShotsOn} away={awayShotsOn} homeTeam={homeTeam} awayTeam={awayTeam} />}
                    <VisualStatCompare label="Corners" home={stats?.home?.corners} away={stats?.away?.corners} homeTeam={homeTeam} awayTeam={awayTeam} />
                    <VisualStatCompare label="Fouls" home={stats?.home?.fouls} away={stats?.away?.fouls} homeTeam={homeTeam} awayTeam={awayTeam} />
                    <VisualStatCompare label="Saves" home={stats?.home?.saves} away={stats?.away?.saves} homeTeam={homeTeam} awayTeam={awayTeam} />
                </>}
                <div className="col-span-full"><MatchTimeline events={events} /></div>
            </div>
        )}
      </div>
      <div id={panelId('lineups')} role="tabpanel" aria-labelledby={tabId('lineups')} hidden={activeTab !== 'lineups'} tabIndex={activeTab === 'lineups' ? 0 : -1} className="p-4 min-h-[250px] bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
        {activeTab === 'lineups' && (
            <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-500 -m-4">
                <PitchLineup data={{ lineups: lineups }} dbData={dbData} />
                <div className="p-4 bg-white border-t border-slate-100">
                    <PlayerRatingsWidget communityWrites={communityWrites} turnstileSiteKey={turnstileSiteKey} matchId={matchId} lineups={lineups} status={liveData?.status || dbData?.status} matchDate={dbData?.match_date} />
                </div>
            </div>
        )}
      </div>
    </div>
  );
}

