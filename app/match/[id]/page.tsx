import {buildVerifiedHeadToHead} from '@/lib/media/verified-h2h.mjs';
export const runtime = 'edge';
export const revalidate = 3;

import { createClient as createPublicClient } from '@supabase/supabase-js';
import { env } from 'cloudflare:workers';
import { getPostgresMatchById, getPostgresMatchPlaybackById, listPostgresMatchesWindow, getPostgresTeamForm } from '@/lib/adapters/postgres-matches';
import { getPublicHomepageSettings } from '@/lib/adapters/postgres-homepage';
import { getPostgresPublicMotmShareLeader } from '@/lib/adapters/postgres-community';
import {mediaChatWritesEnabled} from '@/lib/media/community-chat-readiness';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Metadata, ResolvingMetadata } from 'next';
import { cache } from 'react';
import { ChevronLeft } from 'lucide-react';

import SecureMatchPlayer from '@/app/components/SecureMatchPlayer';
import MatchTemporarilyUnavailable from '@/app/components/MatchTemporarilyUnavailable';
import ShareButton from '@/app/components/ShareButton';
import MatchHeaderClient from '@/app/components/MatchHeaderClient';
import MatchMobileHub from '@/app/components/MatchMobileHub';
import ScoreAxisWidget from '@/app/components/ScoreAxisWidget';
import { getPostgresVerifiedHeadToHead } from '@/lib/adapters/postgres-matches';
import type { PlayerMatchPerformances } from '@/lib/media/player-match-performances.mjs';
import { getEspnEditorialSupplement } from '@/lib/adapters/espn-editorial-supplement';
import HeadToHeadStats from '@/app/components/HeadToHeadStats';
import { listPublicMatchEditorial } from '@/lib/adapters/postgres-editorial';
import MarkdownRenderer from '@/app/components/MarkdownRenderer';
import ViewerDateTime from '@/app/components/ViewerDateTime';

import { getExternalData } from '@/app/lib/matchService';
import { getTeamForm } from '@/app/lib/teamForm';
import { MatchLiveProvider } from '@/app/providers/MatchLiveProvider';
import GoalRushTicker from '@/app/components/GoalRushTicker';
import PredictMatchSubmission from '@/app/components/PredictMatchSubmission';
import { serializeJsonLd } from '@/lib/seo/json-ld';
import { isFinishedMatchStatus, isLiveMatchStatus, isStaleScheduledMatch } from '@/lib/media/match-phase';

const sanitizeUrl = (url: string | null | undefined) => {
    if (!url) return null;
    const trimmed = url.trim();
    if (!trimmed || trimmed.toLowerCase() === 'streamio') return trimmed || null;
    if (trimmed.startsWith('//') || trimmed.includes(String.fromCharCode(92))) return null;
    const rawPath = trimmed.split(/[?#]/, 1)[0];
    if (rawPath.split('/').some(segment => segment === '..')) return null;
    try {
        let parsed: URL;
        try {
            parsed = new URL(trimmed);
        } catch {
            parsed = new URL(trimmed, 'https://factsport.invalid');
            if (parsed.origin !== 'https://factsport.invalid') return null;
            return `${parsed.pathname}${parsed.search}${parsed.hash}`;
        }
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
        return parsed.toString();
    } catch {
        return null;
    }
};

const isPostgresMatchDetail = () => process.env.FACTSPORT_MATCH_DETAIL_BACKEND === 'postgres';

const getMatchData = cache(async (id: string): Promise<any> => {
    if (isPostgresMatchDetail()) {
        const row = await getPostgresMatchById(id);
        if (!row) return null;
        return {
            ...row,
            widget_id: row.provider_widget_id || null,
            displayClock: row.display_clock || '',
        };
    }
    if (process.env.NODE_ENV !== 'development') return null;

    // Development-only parity fallback. Production Media pages never read the
    // legacy Supabase match row or its Prediction-only columns.
    const supabase = createPublicClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { data, error } = await supabase.from('matches')
        .select('id, api_id, espn_id, league, home_team, away_team, home_score, away_score, match_date, status, home_logo, away_logo, video_url, livestream_url, audio_url, widget_id, venue, stage, match_group, match_events, stats, lineups, h2h, referees, displayClock')
        .eq('id', id).single();
    if (error) return null;
    return data;
});

const getMatchPlayback = cache(async (id: string): Promise<any> => {
    if (isPostgresMatchDetail()) return getPostgresMatchPlaybackById(id);
    if (process.env.NODE_ENV !== 'development') return null;
    const match: any = await getMatchData(id);
    if (!match) return null;
    return {
        id: match.id, match_date: match.match_date, status: match.status,
        video_url: match.video_url, livestream_url: match.livestream_url, audio_url: match.audio_url,
    };
});


// Next 15 Dynamic Route Types
type Props = {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params, searchParams }: Props, parent: ResolvingMetadata): Promise<Metadata> {
    const resolvedParams = await params;
    const resolvedSearchParams = await searchParams;
    const [matchResult, playbackResult] = await Promise.allSettled([getMatchData(resolvedParams.id), getMatchPlayback(resolvedParams.id)]);
    if (matchResult.status === 'rejected') {
        return {
            title: 'Match details temporarily unavailable | FactSport',
            robots: { index: false, follow: false },
        };
    }
    const match = matchResult.value;
    const playback = playbackResult.status === 'fulfilled' ? playbackResult.value : null;

    if (!match) return { title: 'Match Not Found | FactSport' };

    const status = (match.status || '').trim().toUpperCase();
    const isLive = isLiveMatchStatus(status);
    const isFinished = isFinishedMatchStatus(status);
    const isStaleScheduled = isStaleScheduledMatch(status, match.match_date);

    // Never contact the archived D1-capable external live Worker from V2.
    // SEO metadata uses the canonical PostgreSQL snapshot until a verified,
    // internally cached fast-read projection is available for server rendering.
    // Unknown scores stay unknown rather than being published as 0–0.
    const hScore: number | null = typeof match.home_score === 'number' ? match.home_score : null;
    const aScore: number | null = typeof match.away_score === 'number' ? match.away_score : null;
    const scoreText = `${hScore ?? '–'}-${aScore ?? '–'}`;

    let title = `${match.home_team} vs ${match.away_team} H2H, Stats & Live Score | FactSport`;
    let description = `View match details, team form, starting lineups and live updates for ${match.home_team} vs ${match.away_team} in the ${match.league}.`;
    let label = 'UPCOMING MATCH';

    if (isStaleScheduled) {
        title = `Match status unconfirmed: ${match.home_team} vs ${match.away_team} | FactSport`;
        description = `The latest confirmed match status is not available for ${match.home_team} vs ${match.away_team}. Check back for verified updates.`;
        label = 'STATUS UNCONFIRMED';
    }

    if (isLive) {
        title = `🔴 LIVE: ${match.home_team} ${scoreText} ${match.away_team}`;
        description = `Follow the live score, minute-by-minute text commentary, and live match stats for ${match.home_team} vs ${match.away_team}.`;
        label = 'LIVE MATCH UPDATE';
    } else if (isFinished) {
        title = `${match.home_team} ${scoreText} ${match.away_team} Result, Highlights & Match Stats`;
        description = `Full time result: ${match.home_team} ${scoreText} ${match.away_team}. Watch the highlights, review the match report, and check the final match stats.`;
        label = 'FULL TIME RESULT';
    }

    const getStartingPlayers = (side: 'home' | 'away'): Array<{ name: string; is_starter: true }> => {
        const players = match.lineups?.[side];
        if (!Array.isArray(players)) return [];
        return players
            .filter((player: any) => player && typeof player === 'object' && player.is_starter === true)
            .map((player: any) => ({
                name: typeof player.name === 'string' ? player.name.trim() : '',
                is_starter: true as const,
            }))
            .filter((player: { name: string }) => player.name.length > 0)
            .slice(0, 11);
    };
    const homeStartingPlayers = getStartingPlayers('home');
    const awayStartingPlayers = getStartingPlayers('away');
    const hasCompleteStartingLineups = homeStartingPlayers.length === 11 && awayStartingPlayers.length === 11;
    const hasValidFinalScore = Number.isSafeInteger(hScore) && (hScore as number) >= 0 &&
        Number.isSafeInteger(aScore) && (aScore as number) >= 0;
    const communityBackend = env.FACTSPORT_MEDIA_COMMUNITY_BACKEND ?? process.env.FACTSPORT_MEDIA_COMMUNITY_BACKEND;
    const motmLeader = isFinished && communityBackend === 'postgres'
        ? await getPostgresPublicMotmShareLeader(resolvedParams.id).catch(() => null)
        : null;

    if (motmLeader) {
        title = `${motmLeader.playerName} leads FactSport fan MOTM vote | FactSport`;
        description = `${motmLeader.playerName} leads the FactSport fan vote for ${match.home_team} vs ${match.away_team}, with ${motmLeader.votes} recorded ${motmLeader.votes === 1 ? 'vote' : 'votes'}.`;
    }

    const ogDataObj = motmLeader
        ? {
            type: 'motm',
            home: match.home_team,
            away: match.away_team,
            league: match.league,
            player: motmLeader.playerName,
            votes: motmLeader.votes,
        }
        : isLive
        ? {
            type: 'live',
            home: match.home_team,
            away: match.away_team,
            league: match.league,
            homeScore: hScore,
            awayScore: aScore,
        }
        : isFinished && hasValidFinalScore
        ? {
            type: 'result',
            home: match.home_team,
            away: match.away_team,
            league: match.league,
            homeScore: hScore,
            awayScore: aScore,
        }
        : !isLive && !isFinished && !isStaleScheduled && hasCompleteStartingLineups
            ? {
                type: 'lineups',
                home: match.home_team,
                away: match.away_team,
                homeFormation: match.lineups?.formations?.home,
                awayFormation: match.lineups?.formations?.away,
                homeXI: homeStartingPlayers,
                awayXI: awayStartingPlayers,
            }
            : {
                type: 'versus',
                home: match.home_team,
                away: match.away_team,
                homeLogo: match.home_logo,
                awayLogo: match.away_logo,
                hScore: isLive || isFinished ? hScore ?? undefined : undefined,
                aScore: isLive || isFinished ? aScore ?? undefined : undefined,
                label: label,
                homeTla: match.home_team?.substring(0, 3).toUpperCase(),
                awayTla: match.away_team?.substring(0, 3).toUpperCase()
            };

    const jsonStr = JSON.stringify(ogDataObj);
    const bytes = new TextEncoder().encode(jsonStr);
    const binStr = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join("");
    const encodedData = btoa(binStr).replace(/\+/g, '-',).replace(/\//g, '_').replace(/=+$/, '');

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://factsport.com';
    const ogImageUrl = `${appUrl}/api/og?data=${encodedData}`;

    const previousImages = (await parent).openGraph?.images || [];
    const mediaUnlockAt = new Date(match.match_date).getTime() - 15 * 60 * 1000;
    const mediaUnlocked = !isStaleScheduled && (isFinished || isLive || (Number.isFinite(mediaUnlockAt) && Date.now() >= mediaUnlockAt));
    const activeVideoUrl = mediaUnlocked ? sanitizeUrl(isFinished ? playback?.video_url : playback?.livestream_url) : null;

    const isPlayerShare = resolvedSearchParams?.embed === 'true' || resolvedSearchParams?.play === 'true';

    if (isPlayerShare && activeVideoUrl) {
        return {
            title,
            description,
            openGraph: {
                title,
                description,
                type: 'video.other',
                images: [ogImageUrl, ...previousImages],
                videos: [{ url: activeVideoUrl, secureUrl: activeVideoUrl }]
            },
            twitter: {
                card: 'player',
                title,
                description,
                images: [ogImageUrl],
                players: [{
                    playerUrl: `${appUrl}/embed/${match.id}`,
                    streamUrl: activeVideoUrl,
                    width: 1280,
                    height: 720
                }]
            }
        };
    }

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            type: 'website',
            images: [ogImageUrl, ...previousImages]
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [ogImageUrl]
        }
    };
}

export default async function MatchDetailsPage({ params, searchParams }: Props) {
  const resolvedParams = await params;
  if (!resolvedParams?.id) return notFound();

  const [matchResult, playbackResult] = await Promise.allSettled([
      getMatchData(resolvedParams.id),
      getMatchPlayback(resolvedParams.id),
  ]);
  if (matchResult.status === 'rejected') {
    return <MatchTemporarilyUnavailable />;
  }
  const dbData = matchResult.value;
  if (!dbData) return notFound();
  const matchEditorial = process.env.FACTSPORT_EDITORIAL_BACKEND === 'postgres'
    ? await listPublicMatchEditorial(String(dbData.id)).catch(()=>[]) : [];

  const playback = playbackResult.status === 'fulfilled' ? playbackResult.value : null;
  let matchSupplementUnavailable = playbackResult.status === 'rejected';

  // Only the safe public match projection crosses into client components.
  // Raw stream URLs stay server-side and VIP analysis is fetched through an
  // authenticated API that verifies the user's profile on the server.
  const clientMatchData = {
      id: dbData.id,
      api_id: dbData.api_id,
      espn_id: dbData.espn_id,
      source: dbData.source,
      source_updated_at: dbData.source_updated_at,
      final_result_provider: dbData.final_result_provider,
      final_result_verified_at: dbData.final_result_verified_at,
      league: dbData.league,
      home_team: dbData.home_team,
      away_team: dbData.away_team,
      home_score: dbData.home_score,
      away_score: dbData.away_score,
      match_date: dbData.match_date,
      status: dbData.status,
      home_logo: dbData.home_logo,
      away_logo: dbData.away_logo,
      venue: dbData.venue,
      stage: dbData.stage,
      match_group: dbData.match_group,
      match_events: dbData.match_events,
      stats: dbData.stats,
      lineups: dbData.lineups,
      h2h: dbData.h2h,
      referees: dbData.referees,
      widget_id: dbData.widget_id || dbData.provider_widget_id || null,
      displayClock: dbData.displayClock || dbData.display_clock || '',
  };

  let rawData: any = null;
  try {
      rawData = await getExternalData(clientMatchData);
  } catch {
      matchSupplementUnavailable = true;
      rawData = await getExternalData({ ...clientMatchData, espn_id: null });
  }
  const data: any = rawData ? { ...rawData } : {};
  // Prediction probabilities belong to the separate private product and must not
  // be serialized through the public Media match page or its live context.
  delete data.predictor;

  let playerPerformances:PlayerMatchPerformances|null=null;
  const completedForPerformances=['FT','FINISHED','AET','PEN'].includes(String(dbData.status||'').trim().toUpperCase());
  if (isPostgresMatchDetail()) {
      const fixture={id:String(dbData.id),home_team:String(dbData.home_team),away_team:String(dbData.away_team),match_date:new Date(dbData.match_date).toISOString()};
      data.h2h = null;
      try {
          data.h2h = await getPostgresVerifiedHeadToHead(fixture);
      } catch {
          matchSupplementUnavailable = true;
      }
      if (dbData.espn_id && (completedForPerformances || (!data.h2h || data.h2h.matches.length<5) || !Array.isArray(data.referees) || !data.referees.length)) {
          try {
              const extra=await getEspnEditorialSupplement({...fixture,espn_id:String(dbData.espn_id)});
              if(completedForPerformances && extra?.playerPerformances?.eventId===String(dbData.espn_id))playerPerformances=extra.playerPerformances;
              if(extra?.historicalRows.length) {
                  try {
                      data.h2h=await getPostgresVerifiedHeadToHead(fixture,extra.historicalRows)||data.h2h;
                  } catch {
                      data.h2h=data.h2h||buildVerifiedHeadToHead(extra.historicalRows,fixture);
                      matchSupplementUnavailable = true;
                  }
              }
              if(extra?.referees.length && (!Array.isArray(data.referees) || !data.referees.length)) {
                  data.referees=extra.referees;
                  clientMatchData.referees=extra.referees;
              }
          } catch {
              matchSupplementUnavailable = true;
          }
      }
      clientMatchData.h2h = data.h2h;
      const [homeFormResult, awayFormResult] = await Promise.allSettled([
          getPostgresTeamForm(dbData.home_team),
          getPostgresTeamForm(dbData.away_team),
      ]);
      data.home_form = homeFormResult.status === 'fulfilled' ? homeFormResult.value : [];
      data.away_form = awayFormResult.status === 'fulfilled' ? awayFormResult.value : [];
      if (homeFormResult.status === 'rejected' || awayFormResult.status === 'rejected') matchSupplementUnavailable = true;
  } else {
      const [homeFormResult, awayFormResult] = await Promise.allSettled([
          getTeamForm(dbData.home_team),
          getTeamForm(dbData.away_team),
      ]);
      data.home_form = homeFormResult.status === 'fulfilled' ? homeFormResult.value : [];
      data.away_form = awayFormResult.status === 'fulfilled' ? awayFormResult.value : [];
      if (homeFormResult.status === 'rejected' || awayFormResult.status === 'rejected') matchSupplementUnavailable = true;
  }

  const currentStatus = (dbData.status || '').trim().toUpperCase();
  const isFinishedApi = isFinishedMatchStatus(currentStatus);
  const isLive = isLiveMatchStatus(currentStatus);
  const isStaleScheduled = isStaleScheduledMatch(data.status || currentStatus, dbData.match_date);
  const structuredEventStatus = currentStatus === 'CANCELLED' || currentStatus === 'CANCELED'
      ? 'EventCancelled'
      : currentStatus === 'POSTPONED'
        ? 'EventPostponed'
        : currentStatus === 'RESCHEDULED'
          ? 'EventRescheduled'
          : null;

  // Raw media URLs remain server-side; the playback API enforces the unlock time.
  const isUniversallyFinished = isFinishedApi;
  const hasVideoSource = !isStaleScheduled && !!sanitizeUrl(isUniversallyFinished ? playback?.video_url : playback?.livestream_url);
  const hasAudioSource = !isStaleScheduled && !isUniversallyFinished && !!sanitizeUrl(playback?.audio_url);
  const hasPlayerSource = hasVideoSource || hasAudioSource;
  const initialPlayerMode: 'video' | 'audio' = hasVideoSource ? 'video' : 'audio';
  const matchStartMs = new Date(dbData.match_date).getTime();
  const matchStartDate = Number.isFinite(matchStartMs) ? new Date(matchStartMs).toISOString() : null;
  if (!matchStartDate) matchSupplementUnavailable = true;

  const hasWidget = !!dbData.widget_id;

  const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      name: `${dbData.home_team} vs ${dbData.away_team}`,
      description: `Live scores, H2H stats, and match information for ${dbData.home_team} vs ${dbData.away_team} in the ${dbData.league}.`,
      ...(matchStartDate ? { startDate: matchStartDate } : {}),
      ...(structuredEventStatus ? { eventStatus: `https://schema.org/${structuredEventStatus}` } : {}),
      sport: 'Soccer',
      competitor: [
          { '@type': 'SportsTeam', name: dbData.home_team, image: sanitizeUrl(dbData.home_logo) || undefined },
          { '@type': 'SportsTeam', name: dbData.away_team, image: sanitizeUrl(dbData.away_logo) || undefined }
      ]
  };

  const now = new Date();
  const windowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const windowEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  let tickerMatches: any[] = [];
  if (isPostgresMatchDetail()) {
      try {
          const rows = await listPostgresMatchesWindow({ from: windowStart, to: windowEnd });
          tickerMatches = rows.slice(0, 50).map((row: any) => ({
              id: row.id, espn_id: row.espn_id, home_team: row.home_team, away_team: row.away_team,
              status: row.status, home_score: row.home_score, away_score: row.away_score,
              match_date: row.match_date, displayClock: row.display_clock || '',
          }));
      } catch {
          matchSupplementUnavailable = true;
      }
  } else if (process.env.NODE_ENV === 'development') {
      const publicSupabase = createPublicClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { data } = await publicSupabase.from('matches')
          .select('id, espn_id, home_team, away_team, status, home_score, away_score, match_date, displayClock')
          .gte('match_date', windowStart).lte('match_date', windowEnd).limit(50);
      tickerMatches = data || [];
  }

  let siteSettings: { announcement_text?: string | null; announcement_link?: string | null; announcement_enabled?: boolean | null } = {};
  if (process.env.FACTSPORT_HOMEPAGE_BACKEND === 'postgres') {
      try {
          siteSettings = (await getPublicHomepageSettings()) || {};
      } catch {
          matchSupplementUnavailable = true;
      }
  } else if (process.env.NODE_ENV === 'development') {
      const publicSupabase = createPublicClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const result = await publicSupabase.from('site_settings')
          .select('announcement_text, announcement_link, announcement_enabled').limit(1).maybeSingle();
      siteSettings = (result.data || {}) as typeof siteSettings;
  }
  const announcement = {
      text: siteSettings.announcement_text || '',
      link: siteSettings.announcement_link || null,
      enabled: siteSettings.announcement_enabled === true
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] text-slate-900 pb-24 font-sans">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />

      {matchSupplementUnavailable && (
          <div role="status" className="mx-auto mt-3 max-w-4xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
              Some live media or supporting match details are temporarily unavailable. Refresh the page to try again.
          </div>
      )}

      <GoalRushTicker allMatches={tickerMatches || []} currentMatchId={dbData.id} />

      <MatchLiveProvider matchId={dbData.id} espnId={dbData.espn_id} source={dbData.source} initialData={data}>
          {!hasWidget ? (
              <div className="w-full">
                  <div className="bg-[#0a1428]">
                      <div className="text-white px-2 py-1.5 flex items-center justify-between border-b border-white/5 max-w-4xl mx-auto">
                          <Link href="/matches" aria-label="Back to matches" className="p-1 bg-white/10 rounded-full hover:bg-white/20 transition"><ChevronLeft size={16} aria-hidden="true" /></Link>
                          <span className="text-[9px] font-black tracking-widest uppercase opacity-80">{dbData.league}</span>
                          <div className="w-6"></div>
                      </div>
                      <MatchHeaderClient dbData={clientMatchData} />
                  </div>

                  <div className="w-full bg-white border-b border-slate-200">
                      <HeadToHeadStats dbData={data} />
                  </div>

                  {hasPlayerSource && (
                       <div className="w-full bg-black">
                           <SecureMatchPlayer
                               matchId={dbData.id}
                               initialMode={initialPlayerMode}
                               matchDate={dbData.match_date}
                               homeTeam={dbData.home_team}
                               awayTeam={dbData.away_team}
                               homeLogo={dbData.home_logo}
                               awayLogo={dbData.away_logo}
                               announcement={announcement}
                           />
                       </div>
                   )}
                      </div>
          ) : (
              <div className="bg-[#0a1428] text-white p-3 shadow-md flex items-center justify-between sticky top-0 z-40">
                  <Link href="/matches" aria-label="Back to matches" className="p-1.5 bg-white/10 rounded-full"><ChevronLeft size={16} aria-hidden="true" /></Link>
                  <span className="text-[10px] font-bold tracking-widest uppercase">{dbData.league}</span>
                  <div className="w-8"></div>
              </div>
          )}

          <div className="max-w-4xl mx-auto mt-3 px-2">
              <div className="mb-3 flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                  <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">{dbData.home_team} vs {dbData.away_team}</p>
                      <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Share this match centre</p>
                  </div>
                  <ShareButton title={`${dbData.home_team} vs ${dbData.away_team} | FactSport Match Centre`} url={`https://factsport.com/match/${dbData.id}`} label="Share match" />
              </div>
              {!hasWidget ? (
                  <MatchMobileHub playerPerformances={playerPerformances} matchId={dbData.id} espnId={dbData.espn_id} dbData={clientMatchData} chatWrites={mediaChatWritesEnabled()} communityWrites={env.FACTSPORT_MEDIA_COMMUNITY_WRITES === 'enabled' && Boolean(env.FACTSPORT_COMMUNITY_HYPERDRIVE?.connectionString)} turnstileSiteKey={env.FACTSPORT_MEDIA_TURNSTILE_SITE_KEY || ''} chatEnabled={(env.FACTSPORT_MEDIA_COMMUNITY_BACKEND ?? process.env.FACTSPORT_MEDIA_COMMUNITY_BACKEND) === 'postgres'} />
              ) : (
                  <ScoreAxisWidget matchId={dbData.widget_id} />
              )}

              {matchEditorial.length > 0 && (
                  <section aria-label="Match editorial" className="my-4 rounded-2xl border border-slate-200 bg-white p-4 md:p-6">
                      <h2 className="mb-4 text-xl font-black text-slate-900">Match preview &amp; analysis</h2>
                      {matchEditorial.map(story=>(
                          <article key={String(story.id)} className="border-t border-slate-100 py-4">
                              <h3 className="mb-2 text-lg font-bold">{String(story.title)}</h3>
                              <p className="mb-4 text-xs text-slate-500">{String(story.author_display_name)} · <ViewerDateTime date={String(story.published_at)} /></p>
                              <MarkdownRenderer content={String(story.body_markdown)} />
                              <Link href={'/news/'+String(story.slug)} className="text-sm font-semibold text-blue-700 underline">Full article and sources</Link>
                          </article>
                      ))}
                  </section>
              )}
              <PredictMatchSubmission matchId={dbData.id} matchDate={dbData.match_date} homeTeam={dbData.home_team} awayTeam={dbData.away_team} matchStatus={dbData.status || ''} />


          </div>
      </MatchLiveProvider>
    </div>
  );
}
