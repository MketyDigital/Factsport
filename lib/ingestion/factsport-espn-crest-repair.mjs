import {sameTeamIdentity} from './factsport-team-identity.mjs';
import {approvedCrestSource} from '../media/team-crest-source.mjs';
import {normalizeEspnScoreboardEvent,linkedEspnIdentityMatches} from './factsport-espn-reconciliation.mjs';
/** A provider team ID must be supplied by the exact linked event, never guessed. */
export function crestCandidates(team){
 const explicit=[team?.logo,...(Array.isArray(team?.logos)?team.logos.map(x=>x?.href):[])].map(approvedCrestSource).filter(Boolean);
 const id=String(team?.id??'');
 const official=/^[0-9]{1,15}$/.test(id)?approvedCrestSource('https://a.espncdn.com/i/teamlogos/soccer/500/'+id+'.png'):null;
 return [...new Set([...explicit,official].filter(Boolean))];
}
export function linkedCrestEvidence(fixture,raw){
 const event=normalizeEspnScoreboardEvent(raw,fixture.league);
 if(!linkedEspnIdentityMatches(fixture,event))return null;
 const competitors=raw.competitions[0].competitors;
 return {home:crestCandidates(competitors.find(x=>x.homeAway==='home')?.team),away:crestCandidates(competitors.find(x=>x.homeAway==='away')?.team)};
}
export async function verifiedCrest(candidates,cache,fetcher=(...args)=>globalThis.fetch(...args)){
 for(const url of candidates){
  if(!approvedCrestSource(url))continue;
  if(!cache.has(url)){
   try{
    const response=await fetcher(url,{method:'GET',headers:{Range:'bytes=0-31'},redirect:'manual',signal:AbortSignal.timeout(10000)});
    const ok=(response.status===200||response.status===206)&&/^image\/(png|jpeg|svg\+xml|webp)(?:;|$)/i.test(response.headers.get('content-type')||'');
    await response.body?.cancel();
    cache.set(url,ok);
   }catch{cache.set(url,false);}
  }
  if(cache.get(url))return url;
 }
 return null;
}

// Exact-event summary fallback. The header must corroborate the stored ID,
// ordered names and kickoff, even when the scoreboard omits the club crest.
export function summaryCrestEvidence(fixture,raw){
 const header=raw?.header,comp=header?.competitions?.[0];
 const id=String(fixture?.espn_id||'');
 if(!/^\d{1,24}$/.test(id)||!comp)return null;
 const ids=[header.id,comp.id].filter(x=>x!=null);
 if(!ids.length||!ids.every(x=>String(x)===id))return null;
 const a=Date.parse(comp.date),b=new Date(fixture.match_date).getTime();
 if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>3*3600000)return null;
 const list=Array.isArray(comp.competitors)?comp.competitors:[];
 const home=list.filter(x=>x?.homeAway==='home'),away=list.filter(x=>x?.homeAway==='away');
 if(home.length!==1||away.length!==1)return null;
 const ht=home[0].team,at=away[0].team;
 const matches=(team,name)=>[team?.displayName,team?.shortDisplayName,team?.name,team?.shortName].some(x=>typeof x==='string'&&sameTeamIdentity(name,x));
 if(!matches(ht,fixture.home_team)||!matches(at,fixture.away_team)||!/^\d{1,15}$/.test(String(ht?.id||''))||!/^\d{1,15}$/.test(String(at?.id||''))||String(ht.id)===String(at.id))return null;
 return {home:crestCandidates(ht),away:crestCandidates(at)};
}
export async function readCrestProvider(url,fetcher=(...args)=>globalThis.fetch(...args)){
 try{
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});
  if(!response.ok)return {error:'http_'+response.status};
  if(Number(response.headers.get('content-length')||0)>5000000)return {error:'size'};
  const body=await response.text();if(body.length>5000000)return {error:'size'};
  try{return {data:JSON.parse(body)};}catch{return {error:'invalid_json'};}
 }catch(e){return {error:e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':e?.name==='TypeError'&&/illegal invocation/i.test(String(e.message))?'runtime_binding':'network'};}
}
