import Link from 'next/link';
import { ArrowUpRight, BarChart3, Trophy, CalendarDays } from 'lucide-react';
import { getPublicMediaCompetition, PUBLIC_MEDIA_COMPETITIONS } from '@/lib/media/competition-catalog';
import MiniStandings from '@/app/components/MiniStandings';
import ServerLeagueLeaders from '@/app/components/ServerLeagueLeaders';

const featuredNames = ['Premier League','La Liga','Bundesliga','Serie A','Ligue 1','Champions League','Europa League','AFCON'];
export default function HomeCompetitionInsights({ leagueName = 'Premier League', showStandings = true }: { leagueName?: string; showStandings?: boolean }) {
    const competition = getPublicMediaCompetition(leagueName);
    const name = competition?.name || 'Premier League';
    return (
        <section aria-labelledby="home-competition-insights" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-[11px] font-bold uppercase tracking-[.18em] text-blue-700">The numbers behind the game</p>
                    <h2 id="home-competition-insights" className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Competition insights</h2>
                    <p className="mt-1 text-sm text-slate-600">Current tables, leading scorers and assists across football.</p>
                </div>
                <Link href="/tournaments" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700">All competitions <ArrowUpRight size={16} aria-hidden="true"/></Link>
            </div>
            <div className={`grid gap-4 ${showStandings ? "lg:grid-cols-2" : ""}`}>
                {showStandings && <div className="min-w-0"><MiniStandings leagueName={name} spotlight/></div>}
                <div className="min-w-0"><ServerLeagueLeaders key={name} leagueName={name} compact/></div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#0a1428] px-5 py-4 text-white">
                    <div className="flex items-center gap-3"><Trophy size={21} className="text-blue-300" aria-hidden="true"/><div><h3 className="font-semibold">Explore competitions</h3><p className="text-xs text-slate-300">Fixtures, results, tables and edition statistics</p></div></div>
                    <span className="text-xs text-slate-300">{PUBLIC_MEDIA_COMPETITIONS.length} competitions</span>
                </div>
                <div className="grid grid-cols-2 divide-x-0 gap-px bg-slate-200 sm:grid-cols-4">
                    {featuredNames.map(n => {
                        const c=getPublicMediaCompetition(n);
                        if(!c)return null;
                        return <Link key={n} href={'/tournaments/'+encodeURIComponent(n)} className="group flex min-h-[88px] min-w-0 items-center justify-between gap-2 bg-white p-3 sm:p-4 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700">
                            <span className="min-w-0"><span className="block text-sm font-semibold leading-tight text-slate-900">{n}</span><span className="mt-1 flex items-center gap-1 text-xs text-slate-500">{c.standingsCode?<BarChart3 size={12} aria-hidden="true"/>:<CalendarDays size={12} aria-hidden="true"/>}{c.standingsCode?'Table & stats':'Fixtures & stats'}</span></span><ArrowUpRight size={15} className="shrink-0 text-slate-400 group-hover:text-blue-700" aria-hidden="true"/>
                        </Link>;
                    })}
                </div>
            </div>
        </section>
    );
}
