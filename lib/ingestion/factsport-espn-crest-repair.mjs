import {sameTeamIdentity} from './factsport-team-identity.mjs';
import {approvedCrestSource} from '../media/team-crest-source.mjs';
import {reviewedCupCrestUrl} from './factsport-reviewed-cup-crests.mjs';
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
  if(!approvedCrestSource(url)&&!reviewedCupCrestUrl(url))continue;
  if(!cache.has(url)){
   try{
    const reviewed=!!reviewedCupCrestUrl(url);
    const response=await fetcher(url,{method:'GET',headers:reviewed?{}:{Range:'bytes=0-31'},redirect:'manual',signal:AbortSignal.timeout(10000)});
    const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    let ok=(response.status===200||response.status===206)&&/^image\/(png|jpeg|svg\+xml|webp)$/.test(mime);
    if(reviewed&&ok){
     // Bounded actual raster validation; never accept HTML or active SVG.
     const reader=response.body?.getReader();
     const chunks=[];let length=0;
     if(reader)try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>350000)break;chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
     const head=chunks[0]||new Uint8Array();
     const text=String.fromCharCode(...head.slice(0,12));
     ok=response.status===200&&length>32&&length<=350000&&((mime==='image/png'&&head[0]===137&&text.slice(1,4)==='PNG')||(mime==='image/webp'&&text.slice(0,4)==='RIFF'&&text.slice(8,12)==='WEBP')||(mime==='image/jpeg'&&head[0]===255&&head[1]===216));
    }else await response.body?.cancel();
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
// Keep provider requests on the known ESPN API origin, including redirects.
function crestProviderUrl(value){
 const url=new URL(String(value));
 if(url.protocol!=='https:'||url.hostname!=='site.api.espn.com'||url.port||url.username||url.password||!url.pathname.startsWith('/apis/site/v2/sports/soccer/'))throw new TypeError('invalid provider URL');
 return url;
}
export async function readCrestProvider(url,fetcher=(...args)=>globalThis.fetch(...args)){
 let source;
 try{source=crestProviderUrl(url);}catch{return {error:'invalid_provider_url'};}
 try{
  const signal=AbortSignal.timeout(12000);
  for(let hop=0;hop<=2;hop++){
   // Pass a plain URL string to Workers and inspect redirects explicitly.
   const response=await fetcher(source.href,{redirect:'manual',signal});
   if([301,302,303,307,308].includes(response.status)){
    const location=response.headers.get('location');
    await response.body?.cancel();
    if(!location||hop===2)return {error:'redirect_limit'};
    try{source=crestProviderUrl(new URL(location,source));}catch{return {error:'redirect_disallowed'};}
    continue;
   }
   if(!response.ok){await response.body?.cancel();return {error:'http_'+response.status};}
   if(Number(response.headers.get('content-length')||0)>5000000){await response.body?.cancel();return {error:'size'};}
   const body=await response.text();if(body.length>5000000)return {error:'size'};
   try{return {data:JSON.parse(body)};}catch{return {error:'invalid_json'};}
  }
  return {error:'redirect_limit'};
 }catch(e){
  const message=String(e?.message||'');
  return {error:e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':/illegal invocation/i.test(message)?'runtime_binding':/redirect/i.test(message)?'network_redirect':/dns|resolve host/i.test(message)?'network_dns':/tls|certificate|ssl/i.test(message)?'network_tls':/subrequest|limit exceeded/i.test(message)?'network_limit':'network'};
 }
}
