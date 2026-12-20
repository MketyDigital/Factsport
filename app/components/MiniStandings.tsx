import Link from 'next/link';
import { selectTableSpotlight } from '@/lib/media/home-competition-spotlight.mjs';
import {teamCrestUrl} from '@/lib/media/team-crest-source.mjs';
import { listCurrentCompetitionStandings } from '@/lib/adapters/postgres-homepage';
import { ChevronRight, BarChart2 } from 'lucide-react';
import { getPublicMediaCompetition } from '@/lib/media/competition-catalog';

export default async function MiniStandings({ leagueName = 'Premier League', spotlight = false }: { leagueName?: string; spotlight?: boolean }) {
    const competition = getPublicMediaCompetition(leagueName);
    const leagueCode = competition?.standingsCode;
    const tableHref = leagueCode
        ? `/standings?league=${encodeURIComponent(leagueName)}`
        : competition
            ? `/tournaments/${encodeURIComponent(competition.name)}`
            : '/tournaments';
    const unavailable = (message: string, actionLabel = 'View full standings') => (
        <section aria-label={`${leagueName} ${leagueCode ? 'standings snapshot' : 'coverage'}`} className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <h3 className="text-[10px] font-black uppercase text-slate-800 tracking-widest">{leagueName} {leagueCode ? 'Table' : 'Coverage'}</h3>
            <p className="mt-2 text-xs text-slate-600">{message}</p>
            <Link href={tableHref} className="mt-3 inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-[9px] font-black uppercase tracking-widest text-blue-700 hover:bg-blue-50 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">
                {actionLabel} <ChevronRight size={12} aria-hidden="true" />
            </Link>
        </section>
    );
    if (!leagueCode) {
        return unavailable(
            competition?.knockoutBracket
                ? 'This competition uses groups and knockout stages. View its fixtures and results for available competition information.'
                : 'No standings table is configured for this competition.',
            competition ? 'View competition' : 'Browse competitions',
        );
    }

    let dbStandings: any[] = [];
    try {
        if (process.env.FACTSPORT_COMPETITIONS_BACKEND === 'postgres') {
            dbStandings = await listCurrentCompetitionStandings(leagueCode);
        } else {
            // Match the other public Media readers: legacy data is available
            // for local development only, never as an implicit production fallback.
            if (process.env.NODE_ENV !== 'development') return unavailable('Standings are not available right now.');
            const { createClient } = await import('@supabase/supabase-js');
            const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
            const result = await supabase
                .from('standings')
                .select('team_name, team_short_name, position, played_games, points')
                .eq('league_code', leagueCode)
                .order('position', { ascending: true });
            dbStandings = result.data || [];
        }
    } catch {
        return unavailable('Standings are not available right now.');
    }

    if (dbStandings.length === 0) return unavailable('Standings are not available right now.');

    const tableSpotlight = spotlight && !competition?.knockoutBracket ? selectTableSpotlight(dbStandings,new Date()) : null;
    const total = dbStandings.length;
    // Get Top 5 and Bottom 3
    const topTeams = dbStandings.slice(0, 5);
    const bottomTeams = dbStandings.slice(Math.max(5, total - 3));

    const safeCount = (value: unknown) => {
        const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
        return Number.isSafeInteger(number) && number >= 0 ? number : '–';
    };
    const renderRow = (team: any) => (
        <tr key={team.team_id || team.team_name} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
            <td className="px-3 py-2.5 text-center font-bold text-slate-500">{safeCount(team.position)}</td>
            <th scope="row" className="max-w-[100px] px-2 py-1.5 text-left font-black uppercase text-slate-700"><span className="flex min-w-0 items-center gap-1">{teamCrestUrl(team.team_crest) && <img src={teamCrestUrl(team.team_crest)} alt="" className="h-5 w-5 shrink-0 object-contain" />}<span className="truncate">{team.team_short_name || team.team_name || 'Team unavailable'}</span></span></th>
            <td className="px-2 py-1.5 text-center font-medium text-slate-500">{safeCount(team.played_games)}</td>
            <td className="px-2 py-1.5 text-right font-black text-slate-900">{safeCount(team.points)}</td>
        </tr>
    );

    return (
        <section aria-label={`${leagueName} standings snapshot`} className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col h-full">
            <div className="bg-[#0a1428] px-3 py-2 flex justify-between items-center">
                <h3 className="text-[10px] font-black uppercase text-white tracking-widest flex items-center gap-1.5">
                    <BarChart2 aria-hidden="true" size={12} className="text-blue-400"/> {leagueName === 'Premier League' ? 'EPL' : leagueName} Table
                </h3>
            </div>
            {tableSpotlight && <div aria-label="Table spotlight" className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-700">Table spotlight · Edition {tableSpotlight.season}</p>
                <div className="mt-2 flex items-center gap-3">
                    {teamCrestUrl(tableSpotlight.crest) && <img src={teamCrestUrl(tableSpotlight.crest)} alt="" width={36} height={36} loading="lazy" decoding="async" className="h-9 w-9 shrink-0 object-contain"/>}
                    <div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-slate-900">{tableSpotlight.team}</p><p className="text-xs text-slate-600">{tableSpotlight.gap===0?'Level on points with second place':tableSpotlight.gap+' '+(tableSpotlight.gap===1?'point':'points')+' ahead of second place'}</p></div>
                    <div className="shrink-0 text-right"><p className="text-2xl font-black tabular-nums text-slate-900">{tableSpotlight.points}</p><p className="text-[10px] font-semibold uppercase text-slate-600">Points</p></div>
                </div>
            </div>}
            <div className="flex-1 p-2 flex flex-col justify-between">
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <caption className="sr-only">{leagueName} standings snapshot. Showing the first five positions and last three positions where available; movement rules are not shown.</caption>
                        <thead className="border-b-2 border-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                            <tr>
                                <th scope="col" className="px-2 py-1 text-center">#</th>
                                <th scope="col" className="px-2 py-1 text-left">Club</th>
                                <th scope="col" className="px-2 py-1 text-center" title="Played">P</th>
                                <th scope="col" className="px-2 py-1 text-right" title="Points">Pts</th>
                            </tr>
                        </thead>
                        <tbody>
                        {topTeams.map(t => renderRow(t))}
                        {total > topTeams.length + bottomTeams.length && <tr><td colSpan={4} className="bg-slate-50 py-0.5 text-center text-[8px] font-black tracking-widest text-slate-500"><span aria-hidden="true">•••</span><span className="sr-only"> Middle teams are omitted from this summary. </span></td></tr>}
                        {bottomTeams.map(t => renderRow(t))}
                        </tbody>
                    </table>
                </div>
                <Link href={tableHref} className="mt-3 flex min-h-10 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 py-2 text-[9px] font-black uppercase tracking-widest text-blue-700 hover:bg-blue-50 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">
                    Full Table <ChevronRight size={12} aria-hidden="true" className="ml-0.5" />
                </Link>
            </div>
        </section>
    );
}
