'use client';

import { useId } from 'react';
import { FootballArtworkScene } from '@/app/components/FootballArtworkScene';
import { editorialArtworkSpec } from '@/lib/media/visual-artwork.mjs';
import { Activity, ArrowUpRight, Zap } from 'lucide-react';

// Updated interface to include loading and fetchPriority
interface NewsArtworkProps {
  image?: string | null;
  team1Logo?: string | null;
  team2Logo?: string | null;
  imageAlt?: string;
  team1Alt?: string;
  team2Alt?: string;
  title?: string;
  className?: string;
  loading?: 'lazy' | 'eager'; // Added this prop
  fetchPriority?: 'high' | 'low' | 'auto'; // Added this prop
  decoding?: 'sync' | 'async' | 'auto'; // Added this prop as it's also relevant for images
}

export default function NewsArtwork({
  image, team1Logo, team2Logo, imageAlt, team1Alt, team2Alt, title,
  className = "", loading = 'lazy', fetchPriority = 'auto', decoding = 'async',
}: NewsArtworkProps) {

  const sceneId=useId();
  // 1. PRIORITY: If an approved image exists, show it.
  if (image) {
    return (
      <div className={`relative overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={image}
          alt={imageAlt || title || "News"}
          className="w-full h-full object-cover"
          loading={loading}
          fetchPriority={fetchPriority}
          decoding={decoding}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a1428]/90 via-[#0a1428]/20 to-transparent"></div>
      </div>
    );
  }

  // Original editorial illustration: no remote or fabricated photography.
  // Team crests are small supporting details; the composition carries the art.
  const design=editorialArtworkSpec({title,category:/transfer|contract|loan/i.test(title||'')?'Transfers':'Football',task:/roundup/i.test(title||'')?'results-roundup':/analysis/i.test(title||'')?'match-analysis':/preview/i.test(title||'')?'editorial-preview':undefined});
  const storyType=design.label;
  const teamMarks = [
    team1Logo ? { url: team1Logo, alt: team1Alt || 'Team' } : null,
    team2Logo ? { url: team2Logo, alt: team2Alt || 'Team' } : null,
  ].filter(Boolean) as Array<{ url: string; alt: string }>;

  return (
    <div role="img" aria-label={title ? `Editorial artwork: ${title}` : 'Factsport football editorial artwork'} className={`group relative isolate overflow-hidden bg-[#071329] motion-safe:transition-transform motion-safe:duration-500 motion-safe:hover:scale-[1.01] motion-reduce:animate-none ${className}`}>
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_74%_32%,rgba(0,178,255,.36),transparent_34%),radial-gradient(ellipse_at_14%_92%,rgba(247,70,91,.22),transparent_40%),linear-gradient(125deg,#071329_12%,#0b1c3a_55%,#11152d)]" />
      <div aria-hidden="true" className="absolute inset-0 opacity-[.14] [background-image:linear-gradient(rgba(255,255,255,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.12)_1px,transparent_1px)] [background-size:34px_34px] [mask-image:linear-gradient(115deg,black,transparent_72%)]" />

      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-[64%] overflow-hidden">
        <FootballArtworkScene accent={design.accent} ink={design.ink} scene={design.scene} variant={design.type} idPrefix={sceneId} style={{width:'100%',height:'100%'}}/>
      </div>
      {fetchPriority==='high'&&<div aria-hidden="true" className="absolute right-0 top-0 h-1/2 w-1/2 bg-gradient-to-bl from-cyan-300/20 to-transparent motion-safe:animate-pulse motion-reduce:animate-none"/>}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#071329]/95 via-[#071329]/65 to-transparent" />

      <div className="absolute inset-0 flex flex-col justify-between p-[6%] md:p-[7%]">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan-100/20 bg-[#071329]/55 px-3 py-1.5 text-[9px] font-black tracking-[.2em] text-cyan-50 backdrop-blur-md md:text-[10px]">
            <Activity size={12} className="text-rose-400" /> {storyType}
          </span>
          <ArrowUpRight aria-hidden="true" size={17} className="text-white/65" />
        </div>

        <div className="relative z-10 max-w-[72%] space-y-3 md:max-w-[62%]">
          <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[.19em] text-cyan-100/75 md:text-[10px]">
            <span className="h-px w-6 bg-rose-400" /> FACTSPORT · MATCH CENTRE
          </div>
          {teamMarks.length > 0 && <div className="flex items-center gap-2" aria-hidden="true">
            {teamMarks.map((mark, index) => <span key={mark.url} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 p-1.5 shadow-[0_5px_18px_rgba(0,0,0,.3)] backdrop-blur-md md:h-10 md:w-10">
              <img src={mark.url} alt={mark.alt} className="h-full w-full object-contain" loading={loading} fetchPriority={fetchPriority} decoding={decoding} />
              {index === 0 && teamMarks.length === 2 && <span className="sr-only"> versus </span>}
            </span>)}
          </div>}
          <h2 className="line-clamp-3 text-pretty text-base font-black leading-[1.12] tracking-[-.025em] text-white drop-shadow-[0_3px_12px_rgba(0,0,0,.45)] md:text-2xl lg:text-3xl">
            {title || 'The story behind the match'}
          </h2>
          <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.16em] text-white/60 md:text-[10px]">
            <Zap size={12} className="fill-amber-300 text-amber-300" /> FACTSPORT · EDITORIAL COVERAGE
          </div>
        </div>

        <div aria-hidden="true" className="relative z-10 flex items-end justify-between border-t border-white/15 pt-2 text-[8px] font-black uppercase tracking-[.2em] text-white/45 md:text-[9px]">
          <span>Live stories. Clear context.</span><span>FS / 01</span>
        </div>
      </div>
    </div>
  );
}
