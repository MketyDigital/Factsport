import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarDays, CircleDollarSign, ShieldCheck } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Free Match Predictions | FactSport',
  description: 'Explore FactSport’s free football predictions. No entry fee, stake, or prize.',
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function FreePlayPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#071326] px-4 py-8 text-white sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between gap-4">
          <a href="/" aria-label="FactSport Predict home"><img src="/logo.png" alt="FactSport" className="h-9 w-auto object-contain" /></a>
          <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.18em] text-cyan-200">Free play</span>
        </header>

        <section className="mt-10 grid items-center gap-8 rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#102b58] via-[#0b1e3d] to-[#071326] p-6 shadow-2xl md:mt-16 md:grid-cols-[1.2fr_.8fr] md:p-10">
          <div>
            <p className="text-xs font-black uppercase tracking-[.2em] text-cyan-300">FactSport · Free Match Picks</p>
            <h1 className="mt-4 max-w-xl text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl">Read the game.<br /><span className="text-cyan-300">Make your call.</span></h1>
            <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300">Choose an upcoming match and predict its result and score. Browsing is open without an account or email prompt. Email is requested only when you submit your first prediction.</p>
            <p className="mt-4 text-xs font-semibold text-cyan-100">Free to play. No entry fee, stake, betting, or prize eligibility through this free-play flow.</p>
            <Link href="/matches" className="mt-7 inline-flex min-h-12 items-center justify-center rounded-xl bg-cyan-300 px-5 text-sm font-black text-[#071326] transition hover:-translate-y-0.5 hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transform-none motion-reduce:transition-none">
              Browse fixtures <ArrowRight size={16} className="ml-2" aria-hidden="true" />
            </Link>
            <nav aria-label="Free play information" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
              <Link href="/free-play/rules" className="underline decoration-slate-600 underline-offset-4 hover:text-white">Free-play rules</Link>
              <Link href="/free-play/privacy" className="underline decoration-slate-600 underline-offset-4 hover:text-white">Privacy notice</Link>
            </nav>
          </div>

          <div aria-hidden="true" className="relative mx-auto aspect-[4/3] w-full max-w-sm overflow-hidden rounded-[2rem] border border-cyan-200/20 bg-gradient-to-br from-emerald-500/20 to-blue-500/10 shadow-[0_24px_70px_rgba(34,211,238,.12)]">
            <div className="absolute inset-4 rounded-[1.5rem] border border-white/25" />
            <div className="absolute left-1/2 top-4 h-[calc(100%-32px)] border-l border-white/20" />
            <div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25" />
            <div className="absolute left-4 right-4 top-1/2 h-px bg-white/20" />
            <div className="absolute left-4 top-1/2 h-16 w-8 -translate-y-1/2 rounded-r-xl border border-l-0 border-white/20" />
            <div className="absolute right-4 top-1/2 h-16 w-8 -translate-y-1/2 rounded-l-xl border border-r-0 border-white/20" />
            <div className="absolute left-[23%] top-[34%] h-3 w-3 rounded-full bg-cyan-200 shadow-[0_0_18px_rgba(165,243,252,.85)]" />
            <div className="absolute right-[25%] bottom-[31%] h-3 w-3 rounded-full bg-white shadow-[0_0_18px_rgba(255,255,255,.75)]" />
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-full border border-white/10 bg-[#071326]/70 px-4 py-2 text-[10px] font-bold text-slate-200 backdrop-blur">
              <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> Fixtures</span>
              <span className="inline-flex items-center gap-1"><ShieldCheck size={12} /> No account</span>
              <span className="inline-flex items-center gap-1"><CircleDollarSign size={12} /> No fee</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
