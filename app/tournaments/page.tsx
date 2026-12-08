export const runtime = 'edge';
export const revalidate = 300;

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Trophy } from 'lucide-react';
import { listCurrentCompetitionDirectory } from '@/lib/adapters/postgres-homepage';
import { PUBLIC_MEDIA_COMPETITIONS } from '@/lib/media/competition-catalog';

export const metadata: Metadata = {
  title: 'Football Tournaments & Competitions | FactSport',
  description: 'Explore football leagues and international tournaments, with fixtures, results, live standings and competition coverage.',
};

export default async function TournamentsPage() {
  let currentByCode = new Map<string, any>();
  let competitionDataUnavailable = false;
  if (process.env.FACTSPORT_COMPETITIONS_BACKEND === 'postgres') {
    try {
      const rows = await listCurrentCompetitionDirectory();
      currentByCode = new Map(rows.map((row: any) => [row.league_code, row]));
    } catch {
      competitionDataUnavailable = true;
    }
  }

  return (
    <main className="min-h-screen bg-[#F0F2F5] text-slate-900 pb-20">
      <section className="bg-[#0a1428] text-white px-5 py-12 md:py-16 border-b border-blue-900/30">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-2 text-red-400 text-[10px] font-black uppercase tracking-[0.22em] mb-4">
            <Trophy size={14} /> Competition centre
          </div>
          <h1 className="text-3xl md:text-5xl font-black tracking-tight">Football tournaments</h1>
          <p className="text-slate-300 text-sm md:text-base max-w-2xl mt-4 leading-relaxed">
            Explore all configured league, cup and international competition pages. Fixture, result and validated table data appears when its source feed is available.
          </p>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 md:px-6 py-10">
        {competitionDataUnavailable && (
          <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
            Current competition details are temporarily unavailable. The competition directory remains available; refresh to try again.
          </div>
        )}
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg md:text-xl font-black">Competitions</h2>
            <p className="text-xs text-slate-700 mt-1">Competition pages show verified data when current-season feeds are available.</p>
          </div>
          <Link href="/standings" className="inline-flex items-center gap-1 rounded-lg text-xs font-bold text-blue-700 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">
            League tables <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {PUBLIC_MEDIA_COMPETITIONS.map((competition) => {
            const current = competition.standingsCode ? currentByCode.get(competition.standingsCode) : null;
            return (
              <Link
                key={competition.name}
                href={`/tournaments/${encodeURIComponent(competition.name)}`}
                aria-label={`${competition.name}: ${competition.description}. Explore fixtures and results.`}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:border-blue-300 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="w-11 h-11 rounded-xl bg-[#0a1428] text-white flex items-center justify-center shrink-0">
                    <span aria-hidden="true" className="text-2xl">{competition.icon}</span>
                  </div>
                  {current && (
                    <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-emerald-700">
                      Table available
                    </span>
                  )}
                </div>
                <div className="mt-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700">{competition.region}</p>
                  <h3 className="text-lg font-black mt-1 group-hover:text-blue-700 transition-colors">{competition.name}</h3>
                  <p className="text-xs text-slate-500 mt-2">{competition.description}</p>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 mt-5 pt-4 text-[10px] font-bold text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={13} aria-hidden="true" />
                    {current ? current.season : 'Fixtures & coverage'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-blue-700 group-hover:gap-2 transition-all">
                    Explore <ArrowRight size={13} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
