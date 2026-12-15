export const runtime = 'edge';
export const revalidate = 300; 

import Link from 'next/link';
import {teamCrestUrl} from '@/lib/media/team-crest-source.mjs';
import { Metadata } from 'next';
import { ChevronLeft, BarChart2, AlertTriangle } from 'lucide-react';
import { listCurrentCompetitionStandings } from '@/lib/adapters/postgres-homepage';
import { serializeJsonLd } from '@/lib/seo/json-ld';
import LeagueLeaders from '@/app/components/LeagueLeaders'; 
import { notFound } from 'next/navigation';

import { PUBLIC_MEDIA_COMPETITIONS } from '@/lib/media/competition-catalog';

const LEAGUE_MAP: Record<string, string> = Object.fromEntries(PUBLIC_MEDIA_COMPETITIONS.flatMap(c=>c.standingsCode?[[c.name,c.standingsCode]]:[]));

export async function generateMetadata({ searchParams }: { searchParams: Promise<any> }): Promise<Metadata> {
    const resolvedParams = await searchParams;
    const requestedLeague = typeof resolvedParams?.league === 'string' ? resolvedParams.league : '';
    const hasRequestedLeague = resolvedParams?.league !== undefined;
    const isSupportedLeague = Object.prototype.hasOwnProperty.call(LEAGUE_MAP, requestedLeague);
    if (hasRequestedLeague && !isSupportedLeague) {
        return { title: 'Standings Unavailable | FactSport', robots: { index: false, follow: false } };
    }
    const league = hasRequestedLeague ? requestedLeague : 'Premier League';
    const title = `${league} Table & Standings | FactSport`;
    const description = `Check the latest ${league} table, points, and recent team form.`;
    // Reuse the existing branded Media Open Graph renderer, with approved
    // league metadata only. Never fabricate ranks or standings results.
    const payload = JSON.stringify({ type: 'standings', league, label: 'League standings' });
    const bytes = new TextEncoder().encode(payload);
    const raw = Array.from(bytes, byte => String.fromCodePoint(byte)).join('');
    const data = btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://factsport.com';
    const ogImage = `${appUrl}/api/og?data=${data}`;
    
    return {
        title,
        description,
        openGraph: {
            title,
            description,
            type: 'website',
            siteName: 'FactSport',
            images: [{ url: ogImage, width: 1200, height: 630, alt: `${league} standings – FactSport` }],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [ogImage],
        }
    }
}

async function getStandings(leagueName: string) {
    const leagueCode = LEAGUE_MAP[leagueName];
    if (!leagueCode || process.env.FACTSPORT_COMPETITIONS_BACKEND !== 'postgres') {
        return { error: 'League tables are temporarily unavailable.', data: [] };
    }
    try {
        const dbStandings = await listCurrentCompetitionStandings(leagueCode);
        if (dbStandings.length === 0) return { error: 'No league table has been published for this competition yet.', data: [] };
        const data = dbStandings.map((entry: any) => {
            const form = String(entry.form || '').split(',').filter((result: string) =>
                ['W', 'D', 'L'].includes(result));
            return {
                season: String(entry.season),
                source_updated_at: String(entry.source_updated_at),
                position: entry.position,
                match_group: entry.match_group,
                team: {
                    id: entry.team_id,
                    name: entry.team_name,
                    shortName: entry.team_short_name || entry.team_name,
                    crest: entry.team_crest,
                },
                playedGames: entry.played_games,
                won: entry.won,
                draw: entry.draw,
                lost: entry.lost,
                goalDifference: entry.goal_difference,
                points: entry.points,
                form: form.join(','),
            };
        });
        return { error: null, data };
    } catch {
        return { error: 'Standings are temporarily unavailable.', data: [] };
    }
}

export default async function StandingsPage({ searchParams }: { searchParams: Promise<any> }) {
    const resolvedParams = await searchParams;
    const requestedLeague = typeof resolvedParams?.league === 'string' ? resolvedParams.league : '';
    const hasRequestedLeague = resolvedParams?.league !== undefined;
    const isSupportedLeague = Object.prototype.hasOwnProperty.call(LEAGUE_MAP, requestedLeague);
    if (hasRequestedLeague && !isSupportedLeague) notFound();
    const validLeague = hasRequestedLeague ? requestedLeague : 'Premier League';
    const { error, data: standings } = await getStandings(validLeague);

    const hasFormData = standings.some((entry: any) => entry.form && entry.form.length > 0);
    const ALL_LEAGUES = Object.keys(LEAGUE_MAP);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: `${validLeague} Table & Standings | FactSport`,
        description: `Check the latest ${validLeague} table, points, and recent team form.`,
        url: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://factsport.com'}/standings?league=${encodeURIComponent(validLeague)}`
    };

    // 🟢 Group the standings if it's a cup
    const groupedStandings = standings.reduce((acc: any, team: any) => {
        const group = team.match_group || 'League';
        if (!acc[group]) acc[group] = [];
        acc[group].push(team);
        return acc;
    }, {});
    const groupKeys = Object.keys(groupedStandings).sort();

    return (
        <div className="min-h-screen w-full min-w-0 max-w-full bg-[#F0F2F5] text-slate-900 pb-20 font-sans">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />

            <div className="bg-[#0a1428] text-white p-3 md:p-4 flex items-center gap-3 md:gap-4 sticky top-0 z-50 shadow-lg">
                <Link href="/matches" aria-label="Back to matches" className="p-1.5 bg-white/10 rounded-full hover:bg-white/20 transition backdrop-blur-sm">
                    <ChevronLeft size={20} aria-hidden="true" />
                </Link>
                <h1 className="font-bold text-base md:text-lg uppercase tracking-wider flex items-center gap-2">
                    <BarChart2 className="text-blue-500" size={18} /> Standings
                </h1>
            </div>

            <div className="bg-white border-b border-slate-200 sticky top-[52px] md:top-[60px] z-40 w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide shadow-sm">
                <div className="flex px-2 md:px-4 py-2.5 md:py-3 space-x-1.5 md:space-x-2 w-max min-w-full">
                    {ALL_LEAGUES.map((league) => (
                        <Link 
                            key={league} 
                            href={`/standings?league=${encodeURIComponent(league)}`} 
                            aria-current={validLeague === league ? 'page' : undefined}
                            scroll={false} 
                            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[9px] font-black uppercase tracking-wider motion-safe:transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 md:px-4 md:py-2 md:text-[10px] ${validLeague === league ? 'bg-blue-600 text-white shadow-md' : 'border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                        >
                            {league === 'Premier League' ? 'EPL' : league}
                        </Link>
                    ))}
                </div>
            </div>

            <div className="w-full min-w-0 p-1.5 md:p-4 max-w-5xl mx-auto mt-2">
                
                {error && (
                    <div className="bg-red-50 border-2 border-red-500 text-red-700 p-4 rounded-xl mb-4 shadow-sm flex flex-col items-center text-center">
                        <AlertTriangle size={32} className="mb-2 text-red-500" />
                        <h3 className="font-black uppercase tracking-widest text-sm mb-1">Standings unavailable</h3>
                        <p className="text-xs font-bold">{error}</p>
                    </div>
                )}

                <div className="flex min-w-0 flex-col lg:flex-row gap-4 mt-4">
                    <div className="w-full min-w-0 lg:flex-[2] fs-visual-panel overflow-hidden">
                        <div className="bg-slate-50 p-2.5 md:p-4 border-b border-slate-200 flex justify-between items-center">
                             <h2 className="font-black text-slate-700 uppercase tracking-widest text-[10px] md:text-sm">{validLeague} Table</h2>
                             {standings.length>0&&<span className="text-xs font-semibold text-slate-700">Season {standings[0].season}</span>}
                        </div>
                        
                        {validLeague==='Champions League'&&standings.length===36&&standings.every((r:any)=>r.season==='2026')&&<p className="p-3 text-xs text-slate-700 bg-blue-50 border-b border-blue-100">2026/27 league phase: positions 1–8 progress directly to the round of 16; 9–24 enter the knockout play-offs; 25–36 are eliminated at the end of the phase. Current positions do not confirm qualification. <a className="underline text-blue-800" href="https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-17-Match-system-league-phase-Online">Competition rules</a></p>}
                        {/* 🟢 DYNAMICALLY RENDERS GROUPS OR LEAGUE */}
                        {groupKeys.map((groupKey, idx) => {
                            const tableGroup = groupedStandings[groupKey];
                            return (
                            <div key={groupKey} className={idx > 0 ? "border-t-4 border-slate-100" : ""}>
                                {groupKey !== 'League' && (
                                    <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200">
                                        <span className="text-xs font-black text-slate-700 uppercase tracking-widest">{groupKey}</span>
                                    </div>
                                )}
                                <div role="region" aria-label={`${validLeague} ${groupKey === 'League' ? 'standings' : `${groupKey} group standings`} table`} tabIndex={0} className="w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
                                    <table className={`w-full text-[10px] md:text-xs ${hasFormData ? 'min-w-[340px] md:min-w-[550px]' : 'min-w-[280px] md:min-w-[400px]'}`}>
                                        <caption className="sr-only">{validLeague} {groupKey === 'League' ? 'standings' : `${groupKey} group standings`}, ordered by league position.</caption>
                                        <thead className="bg-[#f8f9fa] border-b-2 border-slate-200 text-slate-500 font-black uppercase tracking-widest text-[8px] md:text-[9px]">
                                            <tr>
                                                <th scope="col" className="py-2 md:py-3 px-1 md:px-2 text-center w-6 md:w-8">#</th>
                                                <th scope="col" className="py-2 md:py-3 px-1 md:px-2 text-left">Club</th>
                                                <th scope="col" className="py-2 md:py-3 px-0.5 md:px-1 text-center w-5 md:w-6" title="Played">P</th>
                                                <th scope="col" className="py-2 md:py-3 px-0.5 md:px-1 text-center w-5 md:w-6" title="Won">W</th>
                                                <th scope="col" className="py-2 md:py-3 px-0.5 md:px-1 text-center w-5 md:w-6" title="Drawn">D</th>
                                                <th scope="col" className="py-2 md:py-3 px-0.5 md:px-1 text-center w-5 md:w-6" title="Lost">L</th>
                                                <th scope="col" className="py-2 md:py-3 px-0.5 md:px-1 text-center w-6 md:w-8" title="Goal Difference">GD</th>
                                                <th scope="col" className="py-2 md:py-3 px-1 md:px-2 text-center w-8 md:w-10 text-slate-800" title="Points">Pts</th>
                                                {hasFormData && <th scope="col" className="py-2 md:py-3 px-1 md:px-2 text-center w-16 md:w-24">Form</th>}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {tableGroup.map((entry: any) => {
                                                const rawForm = String(entry.form || '');
                                                const formArray = rawForm ? (rawForm.includes(',') ? rawForm.split(',') : rawForm.split('')) : [];
                                                
                                                const teamName = entry.team.shortName || entry.team.name;
                                                const safeUrlName = teamName.replace(/['"]/g, '');

                                                return (
                                                    <tr key={entry.team.id} className="motion-safe:transition-colors motion-reduce:transition-none hover:bg-slate-50">
                                                        <td className="py-2 md:py-2.5 px-1 md:px-2 text-center font-bold text-slate-500">
                                                            <span className="fs-standings-rank">{entry.position}</span>
                                                        </td>
                                                    
                                                    <th scope="row" className="py-2 md:py-2.5 px-1 md:px-2 text-left font-black text-slate-800">
                                                        <Link 
                                                            href={`/matches?team=${encodeURIComponent(safeUrlName)}`}
                                                            aria-label={`${teamName}, position ${entry.position}`}
                                                            className="group flex items-center gap-1.5 rounded md:gap-2 hover:text-blue-600 motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                                                        >
                                                            {entry.team.crest ? (
                                                                <img src={teamCrestUrl(entry.team.crest)} className="h-3.5 w-3.5 object-contain drop-shadow-sm motion-safe:transition-transform motion-safe:group-hover:scale-110 motion-reduce:transform-none motion-reduce:transition-none md:h-5 md:w-5" alt="" />
                                                            ) : (
                                                                <div className="w-3.5 h-3.5 md:w-5 md:h-5 bg-slate-200 rounded-full"></div>
                                                            )}
                                                            <span className="truncate max-w-[90px] md:max-w-[200px]">{teamName}</span>
                                                        </Link>
                                                    </th>

                                                    <td className="py-2 md:py-2.5 px-0.5 md:px-1 text-center text-slate-500 font-medium">{entry.playedGames}</td>
                                                    <td className="py-2 md:py-2.5 px-0.5 md:px-1 text-center text-slate-500">{entry.won}</td>
                                                    <td className="py-2 md:py-2.5 px-0.5 md:px-1 text-center text-slate-500">{entry.draw}</td>
                                                    <td className="py-2 md:py-2.5 px-0.5 md:px-1 text-center text-slate-500">{entry.lost}</td>
                                                    <td className="py-2 md:py-2.5 px-0.5 md:px-1 text-center font-bold text-slate-600">{entry.goalDifference > 0 ? `+${entry.goalDifference}` : entry.goalDifference}</td>
                                                    <td className="py-2 md:py-2.5 px-1 md:px-2 text-center"><span className="inline-flex min-w-8 justify-center rounded-lg bg-slate-900 px-2 py-1 text-xs font-black tabular-nums text-white">{entry.points}</span></td>
                                                    
                                                    {hasFormData && (
                                                        <td className="py-2 md:py-2.5 px-1 md:px-2 text-center">
                                                            <div className="flex items-center justify-center gap-0.5">
                                                                {formArray.map((result: string, i: number) => (
                                                                    <span role="img" key={i} aria-label={result === 'W' ? 'Win' : result === 'L' ? 'Loss' : 'Draw'} className={`w-4 h-4 md:w-5 md:h-5 flex items-center justify-center text-[8px] font-black text-white rounded-md ${result === 'W' ? 'bg-emerald-600' : result === 'L' ? 'bg-rose-600' : 'bg-slate-500'}`}>
                                                                        {result}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        );
                    })}

                    {standings.length === 0 && !error && (
                        <div className="p-10 md:p-16 text-center text-slate-400 flex flex-col items-center">
                            <BarChart2 size={32} className="mb-2 md:mb-3 opacity-20" />
                            <span className="font-bold uppercase tracking-widest text-[9px] md:text-[10px]">Table currently unavailable</span>
                        </div>
                    )}
                </div>

                <div className="w-full min-w-0 lg:flex-1 flex flex-col gap-4">
                    {standings.length > 0 && ['PL','PD','BL1','SA','FL1'].includes(LEAGUE_MAP[validLeague]) && (
                        <LeagueLeaders leagueName={validLeague} />
                    )}
                </div>
                </div>

                <div className="mt-8">
                </div>
            </div>
        </div>
    );
}
