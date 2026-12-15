'use client';

import { teamCrestUrl } from '@/lib/media/team-crest-source.mjs';
import ViewerDateTime from '@/app/components/ViewerDateTime';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSmartInterval } from '@/app/hooks/useSmartInterval'; // 🟢 NEW SHIELD

export default function MatchRow({ match }: { match: any }) {
  const [data, setData] = useState({
    status: match.status,
    home_score: match.home_score,
    away_score: match.away_score,
    clock: match.clock || '',
  });

  const isFetching = useRef(false);
  const now = new Date();
  const matchTime = new Date(match.match_date);
  
  // Keep polling if it's LIVE, IN, or if kickoff passed but it isn't marked FT yet
  const isLive = ['LIVE', 'in'].includes(data.status) || 
                 (now >= matchTime && !['FT', 'post', 'FINISHED'].includes(data.status));

  const fetchScore = async () => {
    if (isFetching.current || !isLive) return;
    isFetching.current = true;

    try {
      const res = await fetch(`/api/match/${match.id}`);
      if (res.ok) {
        const json = await res.json();
        setData({
          status: json.status,
          home_score: json.home.score,
          away_score: json.away.score,
          clock: json.displayClock
        });
      }
    } catch (e) {
    } finally {
      isFetching.current = false;
    }
  };

  // Initial fetch on mount
  useEffect(() => {
      fetchScore();
  }, []);

  // 🟢 CPU SHIELD: Polls every 60s, pauses when hidden, stops completely if not live
  useSmartInterval(fetchScore, isLive ? 60000 : null);

  return (
    <div className="block hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-0">
        <Link href={`/match/${match.id}`} className="block p-4">
            <div className="flex items-center justify-between">
                <div className="flex flex-col items-center justify-center w-12 border-r border-slate-100 pr-3 mr-3 shrink-0">
                    {['LIVE', 'in'].includes(data.status) ? (
                        <div className="text-center">
                            <span className="text-[9px] font-black text-red-600 motion-safe:animate-pulse block mb-1">LIVE</span>
                            <span className="text-[9px] font-bold text-red-600 block">{data.clock ? `${data.clock}'` : 'ON'}</span>
                        </div>
                    ) : (['FT', 'post', 'FINISHED'].includes(data.status)) ? (
                        <span className="text-[10px] font-black text-slate-400">FT</span>
                    ) : (
                        <div className="text-center">
                            <span className="text-[10px] font-bold text-slate-800 block">
                                <ViewerDateTime date={match.match_date} format="time" />
                            </span>
                            <span className="text-[8px] font-bold text-slate-400 uppercase mt-0.5 block">
                                <ViewerDateTime date={match.match_date} format="relative-date" />
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex-1 space-y-2">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-5 h-5 flex items-center justify-center shrink-0">
                                {match.home_logo ? <img src={teamCrestUrl(match.home_logo)} className="w-full h-full object-contain" /> : <div className="w-4 h-4 bg-slate-200 rounded-full"></div>}
                            </div>
                            <span className="text-xs font-bold text-slate-800 line-clamp-1">{match.home_team}</span>
                        </div>
                        {['LIVE', 'in', 'FT', 'post', 'FINISHED'].includes(data.status) && (
                            <span className={`text-xs font-black ${['LIVE', 'in'].includes(data.status) ? 'text-red-600' : 'text-slate-900'}`}>{data.home_score}</span>
                        )}
                    </div>

                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-5 h-5 flex items-center justify-center shrink-0">
                                {match.away_logo ? <img src={teamCrestUrl(match.away_logo)} className="w-full h-full object-contain" /> : <div className="w-4 h-4 bg-slate-200 rounded-full"></div>}
                            </div>
                            <span className="text-xs font-bold text-slate-800 line-clamp-1">{match.away_team}</span>
                        </div>
                        {['LIVE', 'in', 'FT', 'post', 'FINISHED'].includes(data.status) && (
                            <span className={`text-xs font-black ${['LIVE', 'in'].includes(data.status) ? 'text-red-600' : 'text-slate-900'}`}>{data.away_score}</span>
                        )}
                    </div>
                </div>
            </div>
        </Link>

    </div>
  );
}
