'use client';
import {useEffect,useState,Fragment} from 'react';
import Link from 'next/link';
import {teamCrestUrl} from '@/lib/media/team-crest-source.mjs';
import {getPublicMediaCompetition} from '@/lib/media/competition-catalog';
import {matchStandingSnippet} from '@/lib/media/match-standing-snippet.mjs';

export default function MatchStandingSnippet({leagueName,homeTeam,awayTeam}:{leagueName:string;homeTeam:string;awayTeam:string}){
 const competition=getPublicMediaCompetition(leagueName);
 const code=competition?.standingsCode;
 const [rows,setRows]=useState<any[]>([]);
 const [loading,setLoading]=useState(true);
 const [unavailable,setUnavailable]=useState(false);
 useEffect(()=>{
  setRows([]);setLoading(!!code);setUnavailable(false);
  if(!code)return;
  let disposed=false;
  let controller:AbortController|null=null;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const stop=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;const active=controller;controller=null;active?.abort();};
  const refresh=async()=>{
   if(disposed||document.hidden||controller)return;
   const request=new AbortController();controller=request;
   const timeout=setTimeout(()=>request.abort(),12000);
   try{
    const response=await fetch('/api/cache/standings?league='+encodeURIComponent(code),{signal:request.signal,cache:'no-store'});
    if(!response.ok)throw Error('Standings unavailable');
    const result=await response.json();
    if(!Array.isArray(result)||result.length>200)throw Error('Invalid standings');
    if(!disposed&&!request.signal.aborted){setRows(result);setUnavailable(false);}
   }catch{if(!disposed&&!document.hidden&&controller===request)setUnavailable(true);}
   finally{
    clearTimeout(timeout);
    if(controller===request){controller=null;if(!disposed&&!document.hidden){setLoading(false);timer=setTimeout(refresh,60000);}}
   }
  };
  const visibility=()=>{stop();if(!document.hidden)void refresh();};
  document.addEventListener('visibilitychange',visibility);
  void refresh();
  return()=>{disposed=true;stop();document.removeEventListener('visibilitychange',visibility);};
 },[code]);
 const groups=matchStandingSnippet(rows,homeTeam,awayTeam);
 const href=code?'/standings?league='+encodeURIComponent(leagueName):'/tournaments/'+encodeURIComponent(leagueName);
 return <section aria-label="Match standings" className="rounded-xl border border-slate-200 bg-white overflow-hidden">
  <div className="bg-[#0a1428] px-3 py-3 text-xs font-bold text-white">Standings · Match teams</div>
  {loading?<p role="status" className="p-4 text-xs text-slate-600">Loading standings…</p>:groups.length===0?<p role="status" className="p-4 text-xs text-slate-600">{!code?'No league table is available for this competition.':unavailable?'Standings are temporarily unavailable.':'No verified table positions for these teams.'}</p>:groups.map(({group,rows:visible})=><div key={group}>
   {group!=='League'&&<h3 className="px-3 py-2 bg-slate-100 text-xs font-bold">{group}</h3>}
   <table className="w-full text-left text-xs" aria-label={group+' match team positions'}>
    <thead className="bg-slate-50 text-slate-600"><tr><th scope="col" className="p-2">#</th><th scope="col" className="p-2">Club</th><th scope="col" className="p-2 text-center">P</th><th scope="col" className="p-2 text-center">GD</th><th scope="col" className="p-2 text-right">Pts</th></tr></thead>
    <tbody>{visible.map((team,index)=><Fragment key={team.team_id||team.team_name}>
     {index>0&&Number(team.position)-Number(visible[index-1].position)>1&&<tr><td colSpan={5} className="text-center text-slate-500 py-1" aria-label="Other positions omitted">…</td></tr>}
     <tr data-match-participant={team.participant?'true':undefined} className={team.participant?'bg-blue-50 text-blue-900 font-bold':'border-t border-slate-100 text-slate-700'}>
      <td className="p-2">{team.position}</td><th scope="row" className="p-2"><span className="flex items-center gap-2">{teamCrestUrl(team.team_crest)&&<img src={teamCrestUrl(team.team_crest)} alt="" className="w-4 h-4 shrink-0 object-contain"/>}<span>{team.team_short_name||team.team_name}</span></span></th><td className="p-2 text-center">{team.played_games}</td><td className="p-2 text-center">{team.goal_difference}</td><td className="p-2 text-right font-bold">{team.points}</td>
     </tr>
    </Fragment>)}</tbody>
   </table>
  </div>)}
  {groups.length>0&&<p className="px-3 py-2 text-[10px] text-slate-600">Latest published positions, with neighbouring teams.</p>}
  <Link href={href} prefetch={false} className="block border-t border-slate-200 px-3 py-3 text-center text-xs font-bold text-blue-700">{code?'View full standings':'View competition'}</Link>
 </section>;
}
