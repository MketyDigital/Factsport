import Link from 'next/link';
import { ArrowUpRight, CalendarDays, Newspaper } from 'lucide-react';
import ViewerDateTime from '@/app/components/ViewerDateTime';
import NewsArtwork from '@/app/components/NewsArtwork';
import { getPublicMediaCompetition } from '@/lib/media/competition-catalog';

export default function HomeMatchdayGuide({fixtures,analysis}:{fixtures:any[],analysis:any[]}) {
 if(!fixtures.length&&!analysis.length)return null;
 return <section aria-label="Matchday guide and analysis" className="space-y-5">
  {fixtures.length>0&&<section aria-labelledby="matchday-guide-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
   <header className="flex flex-wrap items-center justify-between gap-3 bg-[#0a1428] px-4 py-4 text-white sm:px-5">
    <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-blue-300"><CalendarDays size={15} aria-hidden="true"/> The next 48 hours</p><h2 id="matchday-guide-title" className="mt-1 text-xl font-bold">Matchday guide</h2><p className="mt-1 text-xs text-slate-300">Selected upcoming fixtures from our coverage</p></div>
    <Link href="/matches" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/30 px-3 text-xs font-semibold hover:bg-white/10">All fixtures <ArrowUpRight size={14} aria-hidden="true"/></Link>
   </header>
   <div className="grid gap-px bg-slate-200 sm:grid-cols-2 lg:grid-cols-4">
    {fixtures.map(row=><article key={row.id} className="flex min-w-0 flex-col bg-white p-4">
      {getPublicMediaCompetition(row.league)?<Link href={'/tournaments/'+encodeURIComponent(row.league)} className="text-xs font-semibold text-blue-700 hover:underline">{row.league}</Link>:<p className="text-xs font-semibold text-slate-600">{row.league}</p>}
      <h3 className="mt-2 text-sm font-bold leading-snug text-slate-950">{row.home_team} <span className="font-normal text-slate-500">vs</span> {row.away_team}</h3>
      <p className="mt-2 text-xs text-slate-600"><ViewerDateTime date={row.match_date} format="full"/></p>
      <Link prefetch={false} href={'/match/'+encodeURIComponent(String(row.id))} className="mt-auto inline-flex min-h-10 items-center gap-1.5 pt-2 text-xs font-semibold text-blue-700 hover:underline">Match centre <ArrowUpRight size={13} aria-hidden="true"/></Link>
    </article>)}
   </div>
  </section>}
  {analysis.length>0&&<section aria-labelledby="featured-analysis-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
   <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
    <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-blue-700"><Newspaper size={15} aria-hidden="true"/> From the newsroom</p><h2 id="featured-analysis-title" className="mt-1 text-xl font-bold text-slate-950">Featured match analysis</h2></div>
    <Link href="/news" className="text-xs font-semibold text-blue-700 hover:underline">Newsroom</Link>
   </header>
   <div className="grid gap-px bg-slate-200 sm:grid-cols-3">
    {analysis.map(row=><Link key={row.slug} prefetch={false} href={'/news/'+encodeURIComponent(row.slug)} className="group min-w-0 bg-white p-4 hover:bg-slate-50">
      <div className="aspect-video overflow-hidden rounded-xl bg-slate-100"><NewsArtwork image={row.hero_media_key?'/api/media/'+row.hero_media_key:null} team1Logo={row.team_1_logo_key?'/api/media/'+row.team_1_logo_key:null} team2Logo={row.team_2_logo_key?'/api/media/'+row.team_2_logo_key:null} title={row.title} className="h-full w-full object-cover" loading="lazy"/></div>
      <h3 className="mt-3 text-base font-bold leading-snug text-slate-950 group-hover:text-blue-700">{row.title}</h3>
      <p className="mt-2 text-xs text-slate-600"><ViewerDateTime date={row.original_created_at||row.published_at} format="date"/></p>
      {row.excerpt&&<p className="mt-2 line-clamp-2 text-sm text-slate-600">{row.excerpt}</p>}
      <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700">Read analysis <ArrowUpRight size={13} aria-hidden="true"/></span>
    </Link>)}
   </div>
  </section>}
 </section>;
}
