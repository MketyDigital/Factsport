'use client';

import React, { useState, useEffect } from 'react';
import { Shield, TrendingUp, Activity } from 'lucide-react';

import { STATISTICS_LEAGUE_CODES } from '@/lib/media/competition-statistics.mjs';
import { leadingTotalLabel } from '@/lib/media/home-competition-spotlight.mjs';
import { teamCrestUrl } from '@/lib/media/team-crest-source.mjs';

const LEAGUE_MAP: Record<string, string> = STATISTICS_LEAGUE_CODES;

export interface Leader {
    name: string;
    team: string;
    teamCrest?: string;
    value: number;
    season?: string;
    playerId?: string;
    appearances?: number | null;
}

export type LeaderboardSnapshot = { goals: Leader[]; assists: Leader[]; unavailable: boolean };
export default function LeagueLeaders({ leagueName, edition, compact = false, snapshot }: { leagueName: string; edition?: string; compact?: boolean; snapshot?: LeaderboardSnapshot }) {
    const [leadersType, setLeadersType] = useState<'goals' | 'assists'>('goals');
    const [fetchedList, setActiveList] = useState<Leader[]>([]);
    const [fetchLoading, setIsLoading] = useState(true);
    const [fetchError, setHasError] = useState(false);

    useEffect(() => {
        if (snapshot) return;
        let isMounted = true;

        const fetchLeaders = async () => {
            setIsLoading(true);
            setActiveList([]);
            setHasError(false);
            const leagueCode = LEAGUE_MAP[leagueName];
            if (!leagueCode || edition === 'unknown') {
                setActiveList([]);
                setIsLoading(false);
                return;
            }
            try {
                const response = await fetch(`/api/standings/leaders?league=${encodeURIComponent(leagueCode)}&stat=${leadersType}${edition ? `&edition=${encodeURIComponent(edition)}` : ''}`, {
                    cache: 'no-store',
                });
                if (!response.ok) throw new Error('Player statistics unavailable');
                const data = await response.json();

                if (isMounted) {
                    if (Array.isArray(data) && data.length > 0) {
                        setActiveList(edition ? data.filter((row: Leader) => row.season === edition) : data);
                    } else {
                        setActiveList([]);
                    }
                }
            } catch (error) {
                console.error("Error fetching leaders:", error);
                if (isMounted) { setActiveList([]); setHasError(true); }
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };

        fetchLeaders();
        return () => { isMounted = false; };
    }, [leagueName, leadersType, edition, snapshot]);

    const activeList = snapshot ? snapshot[leadersType] : fetchedList;
    const isLoading = snapshot ? false : fetchLoading;
    const hasError = snapshot ? snapshot.unavailable : fetchError;

    return (
        <div className={`bg-white rounded-2xl border border-slate-200 overflow-hidden ${compact ? "h-full shadow-sm" : "mt-6 shadow-xl"}`}>
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center flex-wrap gap-2">
                <div className="flex items-center gap-2">
                    <TrendingUp size={16} className="text-blue-600" />
                    <h3 className="font-black text-slate-800 uppercase tracking-widest text-xs md:text-sm">
                        {leagueName} Stats Leaders
                    </h3>
                    {!isLoading && activeList[0]?.season && <span className="text-[10px] font-semibold text-slate-500">Edition {activeList[0].season}</span>}
                </div>
                <div className="flex bg-slate-200/60 rounded-lg p-0.5 border border-slate-200">
                    <button
                        type="button" aria-pressed={leadersType === 'goals'} onClick={() => setLeadersType('goals')}
                        className={`px-3 py-1 rounded-md text-[9px] md:text-[10px] font-black uppercase tracking-wider transition ${
                            leadersType === 'goals' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700 hover:text-slate-900'
                        }`}
                    >
                        Goals
                    </button>
                    <button
                        type="button" aria-pressed={leadersType === 'assists'} onClick={() => setLeadersType('assists')}
                        className={`px-3 py-1 rounded-md text-[9px] md:text-[10px] font-black uppercase tracking-wider transition ${
                            leadersType === 'assists' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700 hover:text-slate-900'
                        }`}
                    >
                        Assists
                    </button>
                </div>
            </div>

            <div className="divide-y divide-slate-100 min-h-[150px] relative">
                {isLoading ? (
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="text-slate-600 text-[10px] font-bold uppercase tracking-widest motion-safe:animate-pulse flex items-center gap-2">
                            <Activity size={12} /> Loading Stats...
                        </div>
                    </div>
                ) : activeList.length === 0 ? (
                    <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                        <span className="text-slate-600 text-[10px] font-bold uppercase tracking-widest">
                            {hasError ? 'Statistics temporarily unavailable' : LEAGUE_MAP[leagueName]
                                ? 'Verified statistics not available for this edition'
                                : 'Player Stats Are Not Available For This Competition'}
                        </span>
                    </div>
                ) : (
                    activeList.map((player, index) => (
                        <div key={player.playerId || player.name} className={`p-3 md:p-4 flex items-center justify-between gap-2 transition-colors ${compact && index===0 ? "bg-slate-50 border-l-2 border-blue-600" : "hover:bg-slate-50"}`}>
                            <div className="flex min-w-0 items-center gap-3">
                                <span className="text-[10px] md:text-xs font-black text-slate-400 w-4 text-center">
                                    #{index + 1}
                                </span>
                                <div className="min-w-0">
                                    {compact && snapshot && leadingTotalLabel(activeList,index) && <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-blue-700">{leadingTotalLabel(activeList,index)}</p>}
                                    <h4 className="font-black text-slate-800 text-xs md:text-sm">{player.name}</h4>
                                    <p className="text-[9px] md:text-[10px] text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1 mt-0.5">
                                        {teamCrestUrl(player.teamCrest) ? <img src={teamCrestUrl(player.teamCrest)} alt="" loading="lazy" width={16} height={16} className="object-contain shrink-0" /> : <Shield size={12} className="text-slate-400" />} {player.team}
                                    </p>
                                    {player.appearances != null && <p className="text-[10px] text-slate-500">{player.appearances} appearances</p>}
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full border border-blue-100 shadow-sm">
                                <span className="font-black text-xs md:text-sm">{player.value}</span>
                                <span className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-blue-500">
                                    {leadersType === 'goals' ? 'G' : 'A'}
                                </span>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
