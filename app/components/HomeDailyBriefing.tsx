import Link from 'next/link';
import { ArrowUpRight, Sunrise, Moon } from 'lucide-react';
import NewsArtwork from '@/app/components/NewsArtwork';
import { selectDailyBriefing } from '@/lib/media/home-daily-briefing.mjs';

type BriefingEntry = ReturnType<typeof selectDailyBriefing>[number];
export default function HomeDailyBriefing({entries}:{entries:BriefingEntry[]}) {
    if(!entries.length)return null;
    return <section aria-labelledby="daily-briefing-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#0a1428] px-4 py-4 sm:px-5 text-white">
            <div><p className="text-[10px] font-semibold uppercase tracking-[.19em] text-blue-300">From the newsroom</p><h2 id="daily-briefing-title" className="mt-1 text-xl font-bold tracking-tight">Football daily briefing</h2><p className="mt-1 text-xs text-slate-300">Published matchday previews and results roundups</p></div>
            <Link href="/news" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/30 px-3 text-xs font-semibold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Newsroom <ArrowUpRight size={14} aria-hidden="true"/></Link>
        </div>
        <div className={`grid divide-y divide-slate-200 ${entries.length>1?'md:grid-cols-2 md:divide-x md:divide-y-0':''}`}>
            {entries.map(({kind,day,article})=>{
                const Icon=kind==='morning'?Sunrise:Moon;
                const label=kind==='morning'?'Morning preview':'Evening roundup';
                const dayLabel=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
                return <Link key={article.slug} href={'/news/'+encodeURIComponent(article.slug)} className="group flex min-w-0 gap-3 p-4 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:gap-4 sm:p-5">
                    <div className="h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-28 sm:w-40"><NewsArtwork image={article.image_url} team1Logo={article.team_1_logo} team2Logo={article.team_2_logo} title={article.title} className="h-full w-full object-cover" loading="lazy"/></div>
                    <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-blue-700"><Icon size={15} aria-hidden="true"/>{label}</p>
                        <h3 className="mt-1 text-sm font-bold leading-snug text-slate-950 group-hover:text-blue-700 sm:text-base">{article.title}</h3>
                        <p className="mt-2 text-xs text-slate-600">Matchday <time dateTime={day}>{dayLabel}</time></p>
                        <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700">Read briefing <ArrowUpRight size={12} aria-hidden="true"/></span>
                    </div>
                </Link>;
            })}
        </div>
    </section>;
}
