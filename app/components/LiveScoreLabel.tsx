// @ts-nocheck
'use client';
import { useState, useEffect, useRef } from 'react';
import { useSmartInterval } from '@/app/hooks/useSmartInterval'; 
import {usePublicMatchClock} from '@/app/hooks/usePublicMatchClock';
import MatchTime from '@/app/components/MatchTime'; 
import { fetchLiveMatchDeduplicated, subscribeLiveMatch } from '@/app/utils/liveFetcher';
import { isFinishedMatchStatus, isHalfTimeMatchStatus, isLiveMatchStatus, isPausedMatchStatus, isScheduledMatchStatus } from '@/lib/media/match-phase';

export default function LiveScoreLabel({ 
    matchId, espnId, initialStatus, homeScore, awayScore, displayClock, matchDate, variant = 'small', homeTeam, awayTeam, disablePolling = false 
}: any) {
  const [data, setData] = useState({ status: initialStatus, home: homeScore, away: awayScore, clock: displayClock || '', stats: null as any, final_result_provider: null as string | null, final_result_verified_at: null as string | null });
  
  const hasFetchedLive = useRef(false);
  const isFetching = useRef(false);
  const currentDataStatus = (initialStatus || '').trim().toUpperCase();
  const [matchFinished, setMatchFinished] = useState(isFinishedMatchStatus(currentDataStatus));
  const finalResultVerified = matchFinished && Boolean(data.final_result_provider && data.final_result_verified_at);

  useEffect(() => {
      hasFetchedLive.current = false;
      setMatchFinished(isFinishedMatchStatus(initialStatus));
      if (disablePolling) {
          setData({ status: initialStatus, home: homeScore, away: awayScore, clock: displayClock || '', stats: null });
      } else if (!hasFetchedLive.current) {
          setData(prev => ({ ...prev, status: initialStatus, home: homeScore, away: awayScore, clock: displayClock || '' }));
      }
  }, [initialStatus, homeScore, awayScore, displayClock, disablePolling]);

  const fetchLiveScore = async () => {
      if ((matchFinished && hasFetchedLive.current) || !espnId || isFetching.current || disablePolling) return;
      isFetching.current = true;

      try {
          const matchData = await fetchLiveMatchDeduplicated(espnId, matchId);
          
          if (matchData && !matchData.error && (matchData.source === 'postgres_snapshot' || matchData.stale !== true)) {
              hasFetchedLive.current = true; 
              
              setData(prev => {
                  if (prev.status === matchData.status && prev.home === matchData.home_score && prev.away === matchData.away_score && prev.clock === matchData.displayClock && prev.stats === matchData.stats && prev.final_result_provider === matchData.final_result_provider && prev.final_result_verified_at === matchData.final_result_verified_at) {
                      return prev; 
                  }
                  return { 
                      status: matchData.status, 
                      home: matchData.home_score, 
                      away: matchData.away_score,
                      clock: matchData.displayClock,
                      observedAt: null,
                      stale: true,
                      stats: matchData.stats,
                      final_result_provider: matchData.final_result_provider || null,
                      final_result_verified_at: matchData.final_result_verified_at || null,
                  };
              });

              setMatchFinished(isFinishedMatchStatus(matchData.status));
          }
      } catch (error) {}
      finally {
          isFetching.current = false;
      }
  };

  useEffect(() => {
      if (!disablePolling && espnId && !isLiveMatchStatus(currentDataStatus)) fetchLiveScore();
  }, [disablePolling, espnId, matchId, currentDataStatus]);

  const cleanStatus = (data.status || '').trim().toUpperCase();
  const isLiveNow = isLiveMatchStatus(cleanStatus);
  const isPaused = isPausedMatchStatus(cleanStatus);
  const liveClock = usePublicMatchClock(data.clock,cleanStatus,data.observedAt,data.stale===true);
  const liveStatusLabel = isHalfTimeMatchStatus(cleanStatus) ? 'HT' : isPaused ? cleanStatus : liveClock || 'LIVE';
  const isScheduled = isScheduledMatchStatus(cleanStatus);

  useEffect(() => {
      if (disablePolling || !isLiveNow || !espnId || !matchId) return;
      return subscribeLiveMatch(matchId, espnId, matchData => {
          if (!matchData || matchData.stale === true) return;
          hasFetchedLive.current = true;
          setData(prev => ({
              ...prev,
              status: matchData.status,
              home: matchData.home_score,
              away: matchData.away_score,
              clock: matchData.displayClock || '',
              observedAt: matchData.observedAt || null,
              stale: false,
              stats: matchData.stats || prev.stats,
          }));
          setMatchFinished(isFinishedMatchStatus(matchData.status));
      });
  }, [disablePolling, espnId, matchId, isLiveNow]);
  
  let pollInterval = null;
  if (!disablePolling && espnId) {
      pollInterval = isLiveNow || finalResultVerified ? null : (matchFinished ? 300000 : 60000);
  }

  useSmartInterval(fetchLiveScore, pollInterval);

  const userTime = matchDate ? new Date(matchDate).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : '--:--';
  const isHT = isHalfTimeMatchStatus(cleanStatus);
  const isFinished = isFinishedMatchStatus(cleanStatus);

  const homePens = data.stats?.home_penalties;
  const awayPens = data.stats?.away_penalties;
  const hasPens = homePens !== null && homePens !== undefined;
  const homeHT = data.stats?.home_ht;
  const awayHT = data.stats?.away_ht;
  const hasHT = homeHT !== null && homeHT !== undefined;
  const aggregateText = data.stats?.aggregate;

  if (variant === 'badge') {
      if (isHT) return <span className="bg-amber-500 text-slate-950 text-[9px] font-black px-2 py-0.5 rounded shadow-sm tracking-widest border border-amber-600">HT</span>;
      if (isPaused) return <span className="bg-amber-700 text-white text-[9px] font-black px-2 py-0.5 rounded shadow-sm tracking-widest border border-amber-600">{liveStatusLabel}</span>;
      if (isLiveNow) return <span className="bg-red-600 text-white text-[9px] font-black px-2 py-0.5 rounded motion-safe:animate-pulse shadow-sm tracking-widest border border-red-50">{liveStatusLabel}</span>;
      if (isFinished) return <span className="bg-slate-200 text-slate-600 text-[9px] font-black px-2 py-0.5 rounded tracking-widest shadow-inner border border-slate-300">FT</span>;
      return <span className="bg-slate-100 text-slate-500 text-[9px] font-bold px-2 py-0.5 rounded shadow-inner uppercase tracking-widest border border-slate-200">UPCOMING</span>;
  }

  if (variant === 'large') {
      return (
          <div className="flex justify-between items-center mb-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
              <div className="text-center w-1/3">
                  <div className="text-3xl font-black text-slate-800 tracking-tighter">{data.home ?? '–'}</div>
                  <div className="text-[10px] font-black uppercase text-slate-500 line-clamp-1 mt-1">{homeTeam}</div>
              </div>
              <div className="flex flex-col items-center justify-center">
                  <div className="text-slate-300 font-black text-lg italic mb-1">{isFinished ? 'FT' : isScheduled || isLiveNow ? 'VS' : 'STATUS UNCONFIRMED'}</div>
                  {isHT && <span className="bg-amber-100 text-amber-700 text-[9px] px-2 py-0.5 rounded font-black border border-amber-200">HT</span>}
                  {isPaused && <span className="bg-amber-100 text-amber-700 text-[9px] px-2 py-0.5 rounded font-black border border-amber-200">{liveStatusLabel}</span>}
                  {isLiveNow && !isHT && !isPaused && liveClock && <span className="text-red-500 text-[10px] font-black motion-safe:animate-pulse bg-red-50 px-2 py-0.5 rounded">{liveClock}</span>}
                  {hasPens && <span className="text-[9px] font-black text-amber-500 mt-1">(Pens: {homePens}-{awayPens})</span>}
                  {hasHT && !isHT && (isLiveNow || isFinished) && <span className="text-[9px] text-slate-400 font-bold mt-1">(HT: {homeHT}-{awayHT})</span>}
              </div>
              <div className="text-center w-1/3">
                  <div className="text-3xl font-black text-slate-800 tracking-tighter">{data.away ?? '–'}</div>
                  <div className="text-[10px] font-black uppercase text-slate-500 line-clamp-1 mt-1">{awayTeam}</div>
              </div>
          </div>
      );
  }

  if (isLiveNow) {
    const statusStyle = isHT || isPaused
      ? 'text-amber-700 bg-amber-50 border border-amber-200'
      : 'text-red-600 bg-red-50 border border-red-100 motion-safe:animate-pulse';
    return (
        <div className="flex flex-col items-center justify-center">
            <span className={`font-black text-xs px-1.5 py-0.5 rounded flex items-center gap-1 ${statusStyle}`}>
                {liveStatusLabel === 'HT' ? <span className="text-[8px] mr-1">HT</span> : null}
                {data.home} - {data.away}
            </span>
            {isPaused && <span className="mt-0.5 text-[8px] font-bold uppercase text-amber-700">{liveStatusLabel}</span>}
            {hasPens && <span className="text-[9px] text-amber-500 font-black mt-0.5">(Pens: {homePens}-{awayPens})</span>}
            {hasHT && <span className="text-[8px] text-slate-400 font-bold mt-0.5">(HT: {homeHT}-{awayHT})</span>}
            {data.clock && !isHT && !isPaused && <span className="text-[9px] text-red-500 font-bold mt-1">{liveClock}</span>}
        </div>
    );
  }
  
  if (isFinished) return (
      <div className="flex flex-col items-center">
          <span className="text-slate-700 font-black text-[11px] bg-slate-100 border border-slate-200 px-2 py-0.5 rounded shadow-sm">{data.home} - {data.away}</span>
          {hasPens && <span className="text-[8px] text-amber-600 font-bold mt-0.5">(Pens: {homePens}-{awayPens})</span>}
          {hasHT && <span className="text-[8px] text-slate-400 font-bold mt-0.5">(HT: {homeHT}-{awayHT})</span>}
          {aggregateText && <span className="text-[8px] text-blue-500 font-bold mt-0.5">{aggregateText}</span>}
      </div>
  );
  
  return <span className="text-slate-500 text-[10px] font-bold bg-white border border-slate-100 px-2 py-0.5 rounded shadow-sm">{userTime}</span>;
}
