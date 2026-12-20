'use client';
import {useId,useState} from 'react';
import {PLAYER_MATCH_FIELDS,type PlayerMatchPerformances} from '@/lib/media/player-match-performances.mjs';

export default function PlayerMatchPerformancesPanel({performances,homeTeam,awayTeam}:{performances:PlayerMatchPerformances;homeTeam:string;awayTeam:string}){
 const [side,setSide]=useState<'home'|'away'>(performances.home.length?'home':'away');
 const heading=useId();
 const rows=performances[side];
 return <section aria-labelledby={heading} data-player-performances className="rounded-xl border border-slate-200 bg-white overflow-hidden">
  <header className="p-4 bg-slate-50 border-b border-slate-200">
   <h3 id={heading} className="font-bold text-slate-900">Player performances</h3>
   <p className="text-xs text-slate-600 mt-1">Completed match statistics · ESPN · Separate from fan ratings</p>
  </header>
  <div role="group" aria-label="Player performance team" className="grid grid-cols-2 gap-2 p-3">
   {(['home','away'] as const).map(key=><button key={key} type="button" aria-pressed={side===key} onClick={()=>setSide(key)} className={`min-w-0 break-words rounded-lg border px-2 py-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-blue-600 ${side===key?'bg-slate-900 text-white border-slate-900':'bg-white text-slate-700 border-slate-200'}`}>{key==='home'?homeTeam:awayTeam}</button>)}
  </div>
  <div className="px-3 pb-3">
   <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_2rem_2rem_2rem] gap-2 px-2 pb-2 text-[10px] font-bold uppercase text-slate-500"><span>Player</span><span className="text-center">G</span><span className="text-center">A</span><span className="text-center">SH</span></div>
   {rows.length?rows.map(player=><details key={player.playerId} data-player-performance-row className="border-t border-slate-100">
    <summary className="grid grid-cols-[minmax(0,1fr)_2rem_2rem_2rem] gap-2 px-2 py-3 cursor-pointer items-center focus-visible:outline-blue-600">
     <span className="min-w-0"><span className="block break-words text-sm font-semibold text-slate-900">{player.name}</span><span className="block text-[11px] text-slate-500">{[player.number&&'#'+player.number,player.position,player.starter===true?'Starter':player.starter===false?'Substitute':null].filter(Boolean).join(' · ')}</span><span className="text-[10px] text-blue-700">View details</span></span>
     {(['totalGoals','goalAssists','totalShots'] as const).map((key,i)=><span key={key} className="text-center text-sm tabular-nums text-slate-800"><span className="sr-only">{['Goals','Assists','Shots'][i]}: </span>{player.stats[key]??'—'}</span>)}
    </summary>
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 pb-3">
     {PLAYER_MATCH_FIELDS.filter(field=>Object.hasOwn(player.stats,field.key)).map(field=><div key={field.key} className="rounded-lg bg-slate-50 p-2"><dt className="text-[11px] text-slate-600">{field.label}</dt><dd className="font-semibold tabular-nums text-slate-900">{player.stats[field.key]}</dd></div>)}
    </dl>
   </details>):<p className="p-4 text-sm text-slate-600">Verified player statistics are not available for this team.</p>}
   <p className="px-2 pt-3 text-[11px] text-slate-500">G = goals, A = assists, SH = shots. A dash means not reported. Only players with a confirmed appearance are listed.</p>
  </div>
 </section>;
}
