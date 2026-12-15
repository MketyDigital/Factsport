'use client';

import { createContext, useContext, useState, useRef, useEffect } from 'react';
import { useSmartInterval } from '@/app/hooks/useSmartInterval';
import { fetchLiveMatchDeduplicated, subscribeLiveMatch } from '@/app/utils/liveFetcher';
import {mergePublicMatchDetail} from '@/lib/live/merge-public-match-detail.mjs';
import { isFinishedMatchStatus, isLiveMatchStatus } from '@/lib/media/match-phase';

const MatchLiveContext = createContext<any>(null);

export function MatchLiveProvider({ matchId, espnId, source, initialData, children }: { matchId?: string | null, espnId: string | null, source?: string | null, initialData: any, children: React.ReactNode }) {
    const [liveData, setLiveData] = useState(initialData);
    const [finalResultChecks, setFinalResultChecks] = useState(0);
    const isFetching = useRef(false);
    
    const currentStatus = (liveData?.status || '').trim().toUpperCase();
    const isFinished = isFinishedMatchStatus(currentStatus);
    const isLive = isLiveMatchStatus(currentStatus);
    const finalResultVerified = isFinished && liveData?.final_result_provider === 'football-data' && Boolean(liveData?.final_result_verified_at);
    const finalResultCheckWindowComplete = isFinished && finalResultChecks >= 3;
    const isUnlinkedFootballData = !espnId && source === 'football-data';
    const isTerminal = isFinished || ['POSTPONED', 'CANCELLED', 'CANCELED', 'RESCHEDULED'].includes(currentStatus);
    const footballDataPolling = isUnlinkedFootballData && !isTerminal;

    const fetchUpdates = async () => {
        if ((!espnId && !isUnlinkedFootballData) || isFetching.current) return;
        
        isFetching.current = true;
        try {
            // 🟢 USES THE GLOBAL DEDUPLICATOR
            const data = await fetchLiveMatchDeduplicated(espnId, matchId);
            
            const acceptedDatabaseFallback = data?.source === 'postgres_snapshot' && (isUnlinkedFootballData || !isLive);
            if (data && !data.error && (data.stale !== true || acceptedDatabaseFallback)) {
                if (isFinished && data.source === 'postgres_snapshot') {
                    setFinalResultChecks(count => Math.min(3, count + 1));
                }
                setLiveData((prev: any) => mergePublicMatchDetail(prev,data));
            }
        } catch (e) {
            console.error("Live sync error", e);
        } finally {
            isFetching.current = false;
        }
    };

    useEffect(() => {
        if (!espnId || !matchId || !isLive) return;
        return subscribeLiveMatch(matchId, espnId, data => {
            if (!data || data.stale === true) return;
            setLiveData((prev: any) => mergePublicMatchDetail(prev,data));
        }, 'full');
    }, [espnId, matchId, isLive]);

    // 🟢 FIX 1: Sync if Next.js Router soft-navigates and provides newer server data
    useEffect(() => {
        setFinalResultChecks(0);
        setLiveData((prev: any) => prev?.id && initialData?.id && prev.id===initialData.id ? mergePublicMatchDetail(prev,initialData) : initialData);
    }, [matchId, initialData]);

    // 🟢 FIX 2: Force an immediate fetch on mount to overwrite stale Next.js cache
    useEffect(() => {
        if (isUnlinkedFootballData || (espnId && !isLive)) {
            fetchUpdates();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [espnId, source, isLive]);

    let pollInterval = null;
    if (espnId) {
        // Slow canonical snapshot checks discover kickoff and then wait for the
        // verified final-result writer. All in-play fast data arrives by room.
        pollInterval = isLive || finalResultVerified || finalResultCheckWindowComplete ? null : (isFinished ? 300000 : 60000);
    } else if (footballDataPolling) {
        pollInterval = 300000;
    }

    useSmartInterval(fetchUpdates, pollInterval);

    return (
        <MatchLiveContext.Provider value={liveData}>
            {children}
        </MatchLiveContext.Provider>
    );
}

export const useMatchLive = () => useContext(MatchLiveContext);
