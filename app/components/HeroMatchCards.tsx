'use client';
import { teamCrestUrl } from '@/lib/media/team-crest-source.mjs';
import { useState, useEffect, useMemo, useRef, useId } from 'react';
import Link from "next/link";
import { Video, Radio } from "lucide-react";
import MatchTime from '@/app/components/MatchTime';
import { useSmartInterval } from '@/app/hooks/useSmartInterval'; 
import { fetchLiveScoreSnapshotDeduplicated, subscribeLiveMatch } from '@/app/utils/liveFetcher';
import { isFinishedMatchStatus, isHalfTimeMatchStatus, isLiveMatchStatus, isPausedMatchStatus, isScheduledMatchStatus } from '@/lib/media/match-phase';

export default function HeroMatchCards({ heroMatches }: { heroMatches: any[] }) {
    const [liveMatches, setLiveMatches] = useState(heroMatches);
    const isFetching = useRef(false);
    const featuredMatchesHeadingId = useId();

    useEffect(() => {
        setLiveMatches(prev => {
            const prevIds = prev.map(p => p.id).join(',');
            const newIds = heroMatches.map(n => n.id).join(',');
            if (prevIds !== newIds) return heroMatches;
            return prev;
        });
    }, [heroMatches]);

    const scheduledMatches = useMemo(() => liveMatches.filter(m =>
        isScheduledMatchStatus(m.status),
    ), [liveMatches]);
    const scheduledMatchKey = scheduledMatches.map(m => `${m.id}:${m.espn_id || ''}`).sort().join('|');
    const activeMatches = useMemo(() => liveMatches.filter(m =>
        isLiveMatchStatus(m.status) && m.id && m.espn_id,
    ), [liveMatches]);
    const activeMatchKey = activeMatches.map(m => `${m.id}:${m.espn_id}`).sort().join('|');

    const refreshScheduled = async () => {
        if (isFetching.current || scheduledMatches.length === 0) return;
        isFetching.current = true;

        try {
            const payload = await fetchLiveScoreSnapshotDeduplicated();
            if (!Array.isArray(payload?.matches)) return;
            const watchedIds = new Set(scheduledMatches.map(match => String(match.id)));
            const updates = new Map<string, any>(payload.matches
                .filter((match: any) => match?.id && watchedIds.has(String(match.id)))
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
        } finally {
            isFetching.current = false;
        }
    };

    useEffect(() => {
        const unsubscribe = activeMatches.map(match => subscribeLiveMatch(match.id, match.espn_id, data => {
            if (!data || data.stale === true) return;
            setLiveMatches(previous => {
                let changed = false;
                const next = previous.map(item => {
                    if (item.id !== match.id || (item.status === data.status && item.home_score === data.home_score &&
                        item.away_score === data.away_score && item.displayClock === data.displayClock)) return item;
                    changed = true;
                    return { ...item, status: data.status, home_score: data.home_score,
                        away_score: data.away_score, displayClock: data.displayClock };
                });
                return changed ? next : previous;
            });
        }));
        return () => unsubscribe.forEach(stop => stop());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeMatchKey]);

    useEffect(() => { if (scheduledMatchKey) void refreshScheduled(); }, [scheduledMatchKey]);

    const hasActiveMatches = liveMatches.some(m => isLiveMatchStatus(m.status) || isScheduledMatchStatus(m.status));
    useSmartInterval(refreshScheduled, hasActiveMatches && scheduledMatches.length > 0 ? 60000 : null);

    if (!liveMatches || liveMatches.length === 0) return null;

    return (
        <section className="w-full overflow-hidden bg-[#0f1c3a]" aria-labelledby={featuredMatchesHeadingId}>
            {/* 🟢 Tiny Title, No extra margins */}
            <div className="px-3 pt-2 pb-1">
                <h3 id={featuredMatchesHeadingId} className="text-[9px] md:text-[11px] font-black uppercase tracking-widest text-slate-400">Top Matches</h3>
            </div>

            <div role="region" aria-label="Featured match cards" tabIndex={0} className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide px-3 gap-2 pb-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-sky-400">
                 {liveMatches.map((match) => {
                    const currentStatus = String(match.status || '').trim().toUpperCase();
                    const isLive = isLiveMatchStatus(match.status);
                    const isFinished = isFinishedMatchStatus(match.status);
                    const isHalfTime = isHalfTimeMatchStatus(match.status);
                    const isPaused = isPausedMatchStatus(currentStatus);
                    const isCalmLiveStatus = isPaused || isHalfTime;
                    const isScheduled = isScheduledMatchStatus(match.status);
                    const hasMedia = match.livestream_url || match.audio_url || match.video_url;

                    return (
                        <Link key={match.id} href={`/match/${match.id}`} className="block relative z-10 w-[252px] md:w-[310px] shrink-0 snap-center fs-visual-card-interactive focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400">
                            <div className="fs-visual-card fs-stadium-fixture p-4 relative group min-h-[154px]">
                                {match.home_fanart || match.home_stadium ? (
                                    <>
                                        <img src={match.home_fanart || match.home_stadium} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover opacity-20" />
                                        <div className="absolute inset-0 bg-gradient-to-r from-[#14234b]/90 to-transparent"></div>
                                    </>
                                ) : (
                                    <div className="absolute inset-0 bg-gradient-to-r from-[#0a1428] to-[#14234b] opacity-80"></div>
                                )}

                                <div className="relative z-10 h-full flex flex-col justify-between">
                                    <div className="flex justify-between items-start">
                                        <div className="flex items-center gap-1">
                                            {isLive ? (
                                                isCalmLiveStatus ? (
                                                    <div className="bg-amber-700 text-white text-[11px] font-black px-1.5 py-0.5 rounded flex items-center gap-1 shadow-sm">
                                                        {isPaused ? currentStatus : 'HALF TIME'}
                                                    </div>
                                                ) : (
                                                <div className="bg-red-600 text-white text-[11px] font-black px-1.5 py-0.5 rounded motion-safe:animate-pulse flex items-center gap-1 shadow-sm">
                                                    <span className="w-1 h-1 bg-white rounded-full"></span> LIVE
                                                </div>
                                                )
                                            ) : (
                                                <span className="text-[11px] font-bold text-slate-300 uppercase bg-black/30 px-1.5 py-0.5 rounded">{isFinished ? 'FT' : isScheduled ? <MatchTime date={match.match_date} /> : match.status || 'STATUS UNCONFIRMED'}</span>
                                            )}
                                            {hasMedia && (
                                                <div className="bg-blue-600 border border-blue-500 text-white text-[6px] font-bold px-1 py-0.5 rounded flex items-center gap-1 shadow-sm">
                                                    {match.livestream_url || match.video_url ? <Video size={8} /> : <Radio size={8} />}
                                                </div>
                                            )}
                                        </div>
                                        {isLive && !isCalmLiveStatus && match.displayClock !== null && match.displayClock !== undefined && match.displayClock !== '' && <span className="text-xs font-black text-red-400">{match.displayClock}</span>}
                                    </div>
                                    
                                    <div className="flex justify-between items-center mt-auto gap-0.5">
                                        <div className="flex flex-col items-center w-[35%]">
                                            {match.home_logo ? <img src={teamCrestUrl(match.home_logo)} alt={`${match.home_team} crest`} className="w-10 h-10 object-contain mb-0.5"/> : <div aria-hidden="true" className="w-10 h-10 bg-white/10 rounded-full mb-0.5 flex items-center justify-center text-[11px] font-bold text-white">H</div>}
                                            <span className="text-[11px] font-bold text-center text-white truncate w-full mt-2">{match.home_team}</span>
                                        </div>
                                        <div className="flex flex-col items-center justify-center w-[30%]">
                                            <div className="text-2xl font-black tabular-nums bg-black/50 px-1 py-0.5 rounded backdrop-blur-md text-white">
                                                {isScheduled ? <span className="opacity-60 text-[11px]">VS</span> : isLive || isFinished ? `${match.home_score ?? '–'}-${match.away_score ?? '–'}` : match.status || '–'}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-center w-[35%]">
                                            {match.away_logo ? <img src={teamCrestUrl(match.away_logo)} alt={`${match.away_team} crest`} className="w-10 h-10 object-contain mb-0.5"/> : <div aria-hidden="true" className="w-10 h-10 bg-white/10 rounded-full mb-0.5 flex items-center justify-center text-[11px] font-bold text-white">A</div>}
                                            <span className="text-[11px] font-bold text-center text-white truncate w-full">{match.away_team}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </Link>
                    );
                 })}
            </div>
            <style dangerouslySetInnerHTML={{__html: `.scrollbar-hide::-webkit-scrollbar { display: none; } .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }`}} />
        </section>
    );
}
