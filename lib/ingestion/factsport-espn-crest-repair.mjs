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
export async function verifiedCrest(candidates,cache,fetcher=fetch){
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
