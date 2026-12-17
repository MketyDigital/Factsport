'use client';
import { teamCrestUrl } from '@/lib/media/team-crest-source.mjs';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import MatchTime from './MatchTime';
import LiveScoreLabel from './LiveScoreLabel';
import { subscribeLiveMatch } from '@/app/utils/liveFetcher';
import { isFinishedMatchStatus, isLiveMatchStatus, isScheduledMatchStatus } from '@/lib/media/match-phase';

export default function CompactMatchRow({ match: initialMatch, disablePolling = false, showLeague = false }: { match: any, disablePolling?: boolean, showLeague?: boolean }) {
    const [match, setMatch] = useState(initialMatch);

    useEffect(() => { setMatch(initialMatch); }, [initialMatch]);

    const isLive = isLiveMatchStatus(match.status);
    const isFinished = isFinishedMatchStatus(match.status);
    const isScheduled = isScheduledMatchStatus(match.status);

    useEffect(() => {
        if (disablePolling || !isLive || !match.id || !match.espn_id) return;
        return subscribeLiveMatch(match.id, match.espn_id, data => {
            if (!data || data.stale === true) return;
            setMatch((previous: any) => {
                if (previous.status === data.status && previous.home_score === data.home_score &&
                    previous.away_score === data.away_score && previous.displayClock === data.displayClock) return previous;
                return { ...previous, status: data.status, home_score: data.home_score, away_score: data.away_score, displayClock: data.displayClock };
            });
        });
    }, [disablePolling, isLive, match.id, match.espn_id]);

    return (
        // 🟢 THE FIX: Stronger individual background and shadow
        <div className="fs-visual-panel fs-visual-card-interactive group flex flex-col h-full hover:border-blue-200">
            {showLeague && match.league && (
                <div className="px-1.5 py-0.5 bg-slate-50/80 border-b border-slate-100 flex items-center gap-1">
                    <Trophy size={8} className="text-slate-400"/>
                    <span className="text-[7px] font-black text-slate-500 uppercase tracking-widest line-clamp-1">{match.league}</span>
                </div>
            )}
            
            <div className="flex items-stretch p-1 flex-1">
                {/* 🟢 THE FIX: Font size uses inheriting wrapper so it relies purely on local scaling */}
                <div className="w-[38px] shrink-0 flex flex-col items-center justify-center border-r border-slate-100 bg-slate-50/30">
                    {isScheduled ? (
                        <span className="text-[8px] md:text-[9px] font-bold text-slate-500 tracking-tighter text-center w-full whitespace-nowrap"><MatchTime date={match.match_date} /></span>
                    ) : isFinished ? (
                        <span className="text-[8px] font-black text-slate-600">FT</span>
                    ) : isLive ? (
                        <LiveScoreLabel matchId={match.id} espnId={match.espn_id} initialStatus={match.status} displayClock={match.displayClock} variant="badge" disablePolling={disablePolling} />
                    ) : (
                        <span className="text-[7px] font-bold uppercase text-slate-500 text-center">{match.status || 'STATUS UNCONFIRMED'}</span>
                    )}
                </div>

                <Link href={`/match/${match.id}`} className="flex-1 flex flex-col justify-center gap-0.5 min-w-0 pl-1.5 pr-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1 min-w-0">
                            {match.home_logo ? <img src={teamCrestUrl(match.home_logo)} className="w-3 h-3 object-contain shrink-0" alt=""/> : <div className="w-3 h-3 bg-slate-200 rounded-full shrink-0"/>}
                            <span className={`text-[9px] md:text-[10px] font-bold truncate ${isFinished && match.home_score > match.away_score ? 'text-slate-900' : 'text-slate-600'}`}>{match.home_team}</span>
                        </div>
                        {(isLive || isFinished) && <span className={`text-[10px] font-black leading-none ${isFinished && match.home_score > match.away_score ? 'text-slate-900' : 'text-slate-500'}`}>{match.home_score ?? '–'}</span>}
                    </div>
                    
                    <div className="flex items-center justify-between mt-0.5">
                        <div className="flex items-center gap-1 min-w-0">
                            {match.away_logo ? <img src={teamCrestUrl(match.away_logo)} className="w-3 h-3 object-contain shrink-0" alt=""/> : <div className="w-3 h-3 bg-slate-200 rounded-full shrink-0"/>}
                            <span className={`text-[9px] md:text-[10px] font-bold truncate ${isFinished && match.away_score > match.home_score ? 'text-slate-900' : 'text-slate-600'}`}>{match.away_team}</span>
                        </div>
                        {(isLive || isFinished) && <span className={`text-[10px] font-black leading-none ${isFinished && match.away_score > match.home_score ? 'text-slate-900' : 'text-slate-500'}`}>{match.away_score ?? '–'}</span>}
                    </div>
                </Link>

            </div>
        </div>
    );
}
