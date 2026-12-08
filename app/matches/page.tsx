export const runtime = 'edge';
export const revalidate = 5;

import { env } from 'cloudflare:workers';
import Link from 'next/link';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { ChevronLeft } from 'lucide-react';
import MatchesClientView from '@/app/components/MatchesClientView';
import { listPostgresMatchesWindow, getPostgresTeamForm } from '@/lib/adapters/postgres-matches';

export const metadata: Metadata = {
  title: 'Football Fixtures, Live Scores & Results | FactSport',
  description: 'View today\'s football fixtures, live scores, and recent match results from the Premier League, Champions League, La Liga, WorldCup and more.',
};

export default async function AllMatchesPage({ searchParams }: { searchParams: { team?: string } }) {
  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get('x-forwarded-host') || requestHeaders.get('host') || '')
    .split(',')[0].trim().toLowerCase().split(':')[0];
  const bindings = env as unknown as Record<string, unknown>;
  const environment = typeof bindings.FACTSPORT_ENVIRONMENT === 'string'
    ? bindings.FACTSPORT_ENVIRONMENT : process.env.FACTSPORT_ENVIRONMENT || '';
  const rawPrivateHost = typeof bindings.FACTSPORT_PRIVATE_PRODUCT_HOST === 'string'
    ? bindings.FACTSPORT_PRIVATE_PRODUCT_HOST : process.env.FACTSPORT_PRIVATE_PRODUCT_HOST || '';
  let privateHost = '';
  try {
    privateHost = new URL(rawPrivateHost.includes('://') ? rawPrivateHost : `https://${rawPrivateHost}`)
      .hostname.toLowerCase();
  } catch {
    privateHost = '';
  }
  const showFreePlayInvitation = environment === 'production' &&
    requestHost === 'factsport.com' && privateHost === 'predict.factsport.com';
  const resolvedParams = await searchParams;
  const teamFilter = resolvedParams?.team || null;
  let validMatches: any[] = [];
  let teamFormArray: string[] = [];
  let matchesDataUnavailable = false;
  const usePostgres = (env.FACTSPORT_MATCHES_BACKEND ?? process.env.FACTSPORT_MATCHES_BACKEND) === 'postgres';

  if (usePostgres) {
    const from = new Date(), to = new Date();
    if (teamFilter) {
      from.setMonth(from.getMonth() - 2);
      to.setMonth(to.getMonth() + 2);
    } else {
      from.setDate(from.getDate() - 14);
      to.setDate(to.getDate() + 14);
    }
    try {
      validMatches = await listPostgresMatchesWindow({
        from: from.toISOString(),
        to: to.toISOString(),
        teamFilter,
      });
    } catch {
      matchesDataUnavailable = true;
    }
    if (teamFilter) {
      try {
        teamFormArray = await getPostgresTeamForm(teamFilter);
      } catch (error) {
        // Team form is supplementary; keep the primary fixture/result list
        // available when historical form data cannot be read.
        console.error('Unable to load optional team form', error instanceof Error ? error.name : 'UnknownError');
      }
    }
  } else {
    if (process.env.NODE_ENV !== 'development') return notFound();
    // Legacy Supabase remains the verification baseline until the staged
    // feature migration and data contract are approved.
    const { createClient } = await import('@supabase/supabase-js');
    const { getTeamQueryFilter } = await import('@/app/lib/teamAliases');
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    let query = supabase.from('matches').select('*').order('match_date', { ascending: true });
    if (teamFilter) {
      const teamStart = new Date(); teamStart.setMonth(teamStart.getMonth() - 2);
      const teamEnd = new Date(); teamEnd.setMonth(teamEnd.getMonth() + 2);
      query = query.gte('match_date', teamStart.toISOString())
        .lte('match_date', teamEnd.toISOString())
        .or(getTeamQueryFilter(teamFilter))
        .limit(100);
    } else {
      const globalStart = new Date(); globalStart.setDate(globalStart.getDate() - 14);
      const globalEnd = new Date(); globalEnd.setDate(globalEnd.getDate() + 14);
      query = query.gte('match_date', globalStart.toISOString())
        .lte('match_date', globalEnd.toISOString())
        .limit(1500);
    }
    const { data: matches } = await query;
    validMatches = matches || [];
    if (teamFilter) {
      const { getTeamForm } = await import('@/app/lib/teamForm');
      teamFormArray = await getTeamForm(teamFilter);
    }
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Football Fixtures, Live Scores & Results | FactSport',
    description: 'View today\'s football fixtures, live scores, and recent match results.',
    url: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://factsport.com'}/matches`
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] text-slate-900 pb-0 font-sans selection:bg-blue-200">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="bg-[#0a1428] text-white p-3 md:p-4 flex items-center gap-3 sticky top-0 z-50 shadow-md">
        <Link href="/" aria-label="Back to FactSport home" className="p-1.5 rounded-full hover:bg-white/10 transition bg-white/5"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <div>
          <h1 className="font-black text-base md:text-lg leading-none uppercase tracking-tight">Match Center</h1>
          <p className="text-[9px] md:text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Fixtures, Results & Tables</p>
        </div>
      </div>
      {showFreePlayInvitation && (
        <section aria-labelledby="free-play-title" className="mx-auto my-5 grid max-w-5xl items-center gap-5 overflow-hidden rounded-3xl border border-blue-900/10 bg-gradient-to-br from-[#0a1428] via-[#102854] to-[#0c4774] px-5 py-6 text-white shadow-xl md:grid-cols-[1fr_220px] md:px-8">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">A separate free-play experience</p>
            <h2 id="free-play-title" className="mt-2 text-2xl font-black tracking-tight md:text-3xl">Make your call on the match.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Try FactSport’s free predictions on the dedicated Predict site. No entry fee, stake, or prize; browsing needs no account or email. Email is requested only when you submit your first prediction.</p>
            <a href="https://predict.factsport.com/free-play" rel="nofollow noopener noreferrer" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-cyan-300 px-5 text-sm font-black text-[#0a1428] transition hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none">
              Explore free play <span aria-hidden="true" className="ml-2">→</span>
            </a>
          </div>
          <div aria-hidden="true" className="relative mx-auto hidden h-36 w-52 -rotate-3 rounded-[2rem] border border-cyan-200/30 bg-emerald-500/10 shadow-[0_20px_60px_rgba(34,211,238,.13)] md:block">
            <div className="absolute inset-3 rounded-[1.5rem] border border-white/30" />
            <div className="absolute left-1/2 top-3 h-[calc(100%-24px)] border-l border-white/25" />
            <div className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
            <div className="absolute -right-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow-[0_0_20px_rgba(255,255,255,.55)]" />
          </div>
        </section>
      )}
      <MatchesClientView initialMatches={validMatches} teamFilter={teamFilter} teamFormArray={teamFormArray} matchesDataUnavailable={matchesDataUnavailable} />
    </div>
  );
}
