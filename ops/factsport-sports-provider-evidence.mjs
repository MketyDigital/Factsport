// Read-only recovery discovery; never mutate matches, standings or settlement.
import fs from 'node:fs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS as espn,normalizeEspnScoreboardEvent} from './lib/ingestion/factsport-espn-reconciliation.mjs';
import {sameTeamIdentity} from './lib/ingestion/factsport-team-identity.mjs';
import {approvedCrestSource,teamCrestUrl} from './lib/media/team-crest-source.mjs';
import {crestCandidates,verifiedCrest,summaryCrestEvidence} from './lib/ingestion/factsport-espn-crest-repair.mjs';
import {verifyEspnHistoricalMeeting} from './lib/media/espn-editorial-supplement.mjs';
const [input,output]=process.argv.slice(2),audit=JSON.parse(fs.readFileSync(input,'utf8'));
if(audit.summary?.fixtures?.missing!==42||audit.summary?.standings?.missing!==80||audit.h2h?.length!==15)throw Error('unexpected baseline coverage receipt');
const fd=process.env.FACTSPORT_FOOTBALL_DATA_KEY||'';
const codes={PL:'eng.1',PD:'esp.1',BL1:'ger.1',SA:'ita.1',FL1:'fra.1',CL:'uefa.champions',PPL:'por.1',DED:'ned.1',ELC:'eng.2',BSA:'bra.1'};
const id=x=>/^\d{1,15}$/.test(String(x??''))?String(x):null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let fdNext=0,publicNext=0,espnNext=0;
const report={baseline:audit.summary,provider:{footballDataConfigured:!!fd},standings:[],fixtures:[],history:[],errors:[]};
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));
async function get(origin,path){
 const hosts={fd:'https://api.football-data.org',public:'https://factsport.com',espn:'https://site.api.espn.com'};
 const url=new URL(path,hosts[origin]);
 if(url.origin!==hosts[origin]||url.username||url.password||url.hash)throw Error('origin rejected');
 if(origin==='fd'&&!fd)return {error:'not_configured'};
 const next=origin==='fd'?fdNext:origin==='public'?publicNext:espnNext;
 await delay(Math.max(0,next-Date.now()));
 if(origin==='fd')fdNext=Date.now()+7000;
 else if(origin==='public')publicNext=Date.now()+2500;
 else espnNext=Date.now()+350;
 try{
  const r=await fetch(url,{headers:origin==='fd'?{'X-Auth-Token':fd}:{},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){
   const status=r.status;
   if(status===429){const h=r.headers.get('retry-after');const wait=Math.max(60000,/^\d+$/.test(h||'')?Number(h)*1000:0);if(origin==='fd')fdNext=Date.now()+wait;else if(origin==='public')publicNext=Date.now()+wait;else espnNext=Date.now()+wait;}
   await r.body?.cancel();return {error:'HTTP_'+status};
  }
  if(Number(r.headers.get('content-length')||0)>5000000){await r.body?.cancel();return {error:'size'};}
  const text=await r.text();if(text.length>5000000)return {error:'size'};
  return {data:JSON.parse(text)};
 }catch{return {error:'transport_or_json'};}
}
const rosters=new Map(),fdRosters=new Map(),imageCache=new Map();
const teamNames=t=>[t?.displayName,t?.shortDisplayName,t?.name,t?.shortName].filter(x=>typeof x==='string'&&x.trim());
const exact=(t,name,short)=>teamNames(t).some(n=>sameTeamIdentity(n,name)||(short&&sameTeamIdentity(n,short)));
async function roster(league){
 if(!rosters.has(league)){
  const res=await get('espn','/apis/site/v2/sports/soccer/'+league+'/teams?limit=500');
  const sections=(Array.isArray(res.data?.sports)?res.data.sports:[]).flatMap(s=>Array.isArray(s.leagues)?s.leagues:[]);
  const explicit=sections.filter(l=>[l.slug,l.abbreviation].some(x=>String(x||'').toLowerCase()===league.toLowerCase()));
  const chosen=explicit.length===1?explicit[0]:sections.length===1&&explicit.length===0?sections[0]:null;
  const teams=(Array.isArray(chosen?.teams)?chosen.teams:[]).map(t=>t.team).filter(t=>id(t?.id)&&teamNames(t).length);
  // Source endpoint is league-scoped; no global search or name-only guessing.
  rosters.set(league,{teams,error:res.error||(!teams.length?'empty_roster':null)});
 }
 return rosters.get(league);
}
async function fdRoster(code,season){
 const key=code+':'+season;
 if(!fdRosters.has(key)){
  const res=await get('fd','/v4/competitions/'+code+'/teams?season='+season);
  fdRosters.set(key,{teams:res.data?.competition?.code===code&&Array.isArray(res.data.teams)?res.data.teams:[],error:res.error||null});
 }
 return fdRosters.get(key);
}
async function espnCrest(name,short,leagues,exactId=null){
 const candidates=new Map(),errors=[];
 for(const league of leagues){
  const r=await roster(league);if(r.error)errors.push({league,error:r.error});
  for(const t of r.teams){
   if((exactId===null||id(t.id)===exactId)&&exact(t,name,short)){
    const key=id(t.id),prior=candidates.get(key);
    if(!prior)candidates.set(key,{team:t,leagues:[league]});else prior.leagues.push(league);
   }
  }
 }
 if(candidates.size!==1)return {state:candidates.size?'ambiguous':'no_exact_identity',candidateCount:candidates.size,errors};
 const [providerId,c]=[...candidates][0];
 const crest=await verifiedCrest(crestCandidates(c.team),imageCache);
 return {state:crest?'verified_candidate':'image_unavailable',provider:'espn',providerId,providerName:c.team.displayName||c.team.name,evidenceLeagues:c.leagues,crest};
}
for(const group of audit.standings.filter(g=>g.slots.some(s=>!s.available))){
 const res=await get('public','/api/cache/standings?league='+group.code);
 if(!Array.isArray(res.data)){report.errors.push({section:'standings',code:group.code,error:res.error||'shape'});continue;}
 for(const slot of group.slots.filter(s=>!s.available)){
  const rows=res.data.filter(r=>r.team_name===slot.team);
  const out={code:group.code,team:slot.team};
  if(rows.length!==1){report.standings.push({...out,state:'row_missing_or_ambiguous'});continue;}
  const r=rows[0];Object.assign(out,{teamId:r.team_id,season:r.season,group:r.match_group});
  if(teamCrestUrl(r.team_crest)){report.standings.push({...out,state:'already_available'});continue;}
  if(id(r.team_id)&&/^\d{4}$/.test(String(r.season))){
   const directory=await fdRoster(group.code,r.season);
   const found=directory.teams.filter(t=>id(t.id)===id(r.team_id)&&exact(t,r.team_name,r.team_short_name));
   const crest=found.length===1?await verifiedCrest([approvedCrestSource(found[0].crest)].filter(Boolean),imageCache):null;
   if(crest){report.standings.push({...out,state:'verified_candidate',provider:'football-data',providerId:id(found[0].id),providerName:found[0].name,crest});save();continue;}
   out.footballData=directory.error||'no_verified_image';
  }
  report.standings.push({...out,...await espnCrest(r.team_name,r.team_short_name,[codes[group.code]],String(r.team_id).startsWith('espn:')?id(String(r.team_id).slice(5)):null)});save();
 }
}
for(const group of audit.fixtures.filter(g=>g.slots.some(s=>!s.available))){
 const leagues=group.league==='FA Cup'?['eng.fa','eng.1','eng.2','eng.3','eng.4']:group.league==='Coupe de France'?['fra.coupe_de_france','fra.1','fra.2','fra.3']:[espn[group.league]];
 for(const name of new Set(group.slots.filter(s=>!s.available).map(s=>s.team))){
  report.fixtures.push({league:group.league,team:name,...await espnCrest(name,null,leagues)});save();
 }
}
const samples=new Map(audit.h2h.map(h=>[h.id,h]));
const fixtures=new Map();
for(const league of new Set(audit.h2h.map(h=>h.league))){
 for(const type of ['fixtures','results']){
  let cursor=type==='fixtures'?audit.from:audit.to,cursorId='';
  for(let page=0;page<8;page++){
   const query=new URLSearchParams({league,type,cursor});if(cursorId)query.set('cursorId',cursorId);
   const r=await get('public','/api/matches?'+query);
   if(!Array.isArray(r.data)){report.errors.push({section:'fixture_identity',league,type,error:r.error||'shape'});break;}
   for(const f of r.data){const s=samples.get(f.id);if(s&&f.league===s.league&&sameTeamIdentity(f.home_team,s.home)&&sameTeamIdentity(f.away_team,s.away)&&Number.isFinite(Date.parse(f.match_date)))fixtures.set(f.id,f);}
   if([...samples.values()].filter(s=>s.league===league).every(s=>fixtures.has(s.id)))break;
   const last=r.data.at(-1);if(!last||r.data.length<15||last.id===cursorId)break;
   cursor=new Date(last.match_date).toISOString();cursorId=last.id;
   if(type==='fixtures'&&Date.parse(cursor)>Date.parse(audit.to)||type==='results'&&Date.parse(cursor)<Date.parse(audit.from)-86400000)break;
  }
  if([...samples.values()].filter(s=>s.league===league).every(s=>fixtures.has(s.id)))break;
 }
}
const finalScore=x=>Number.isSafeInteger(x)&&x>=0&&x<=99;
function fdMeetings(data,f,current){
 const rows=[],seen=new Set(),h=id(current.homeTeam?.id),a=id(current.awayTeam?.id);
 if(!h||!a||h===a||!Array.isArray(data?.matches))return rows;
 for(const m of data.matches){
  const mid=id(m.id),home=id(m.homeTeam?.id),away=id(m.awayTeam?.id),t=Date.parse(m.utcDate);
  const forward=home===h&&away===a,reverse=home===a&&away===h;
  if(!mid||mid===id(f.api_id)||seen.has(mid)||(!forward&&!reverse)||!Number.isFinite(t)||t>=Math.min(Date.now(),Date.parse(f.match_date))||m.status!=='FINISHED'||!['REGULAR','EXTRA_TIME'].includes(m.score?.duration)||!finalScore(m.score?.fullTime?.home)||!finalScore(m.score?.fullTime?.away))continue;
  if(!exact(m.homeTeam,forward?f.home_team:f.away_team)||!exact(m.awayTeam,forward?f.away_team:f.home_team))continue;
  seen.add(mid);rows.push({provider:'football-data',providerId:mid,competition:m.competition?.code||null,home:m.homeTeam.name,away:m.awayTeam.name,date:new Date(t).toISOString(),homeScore:m.score.fullTime.home,awayScore:m.score.fullTime.away,status:m.score.duration==='EXTRA_TIME'?'AET':'FT'});
 }
 return rows.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,5);
}
for(const sample of audit.h2h){
 const f=fixtures.get(sample.id),out={id:sample.id,league:sample.league,home:sample.home,away:sample.away,meetings:[],providerReceipts:[]};
 if(!f){report.history.push({...out,state:'fixture_not_found'});continue;}
 if(id(f.api_id)&&fd){
  const r=await get('fd','/v4/matches/'+f.api_id),m=r.data;
  if(id(m?.id)===id(f.api_id)&&exact(m.homeTeam,f.home_team)&&exact(m.awayTeam,f.away_team)&&Math.abs(Date.parse(m.utcDate)-Date.parse(f.match_date))<=3*3600000){
   const h=await get('fd','/v4/matches/'+f.api_id+'/head2head?limit=20');
   out.meetings=fdMeetings(h.data,f,m);out.providerReceipts.push({provider:'football-data',state:h.error||'identity_verified',meetings:out.meetings.length});
  }else out.providerReceipts.push({provider:'football-data',state:r.error||'current_identity_mismatch'});
 }
 if(!out.meetings.length&&id(f.espn_id)){
  const r=await get('espn','/apis/site/v2/sports/soccer/all/summary?event='+f.espn_id);
  if(summaryCrestEvidence(f,r.data)){
   const teams=r.data.header.competitions[0].competitors;
   const ht=teams.find(t=>t.homeAway==='home').team,at=teams.find(t=>t.homeAway==='away').team;
   const homeId=id(ht.id),awayId=id(at.id);
   const season=new Date(f.match_date).getUTCFullYear();
   const code=espn[f.league],seen=new Set();
   for(const year of [season,season-1,season-2]){
    const sr=await get('espn','/apis/site/v2/sports/soccer/'+code+'/teams/'+homeId+'/schedule?season='+year);
    out.providerReceipts.push({provider:'espn_schedule',year,state:sr.error||'read',events:Array.isArray(sr.data?.events)?sr.data.events.length:0});
    const events=Array.isArray(sr.data?.events)?sr.data.events:[];
    for(const event of events){
     const normalized=normalizeEspnScoreboardEvent(event,f.league),list=event.competitions?.[0]?.competitors||[];
     const h=list.find(x=>x.homeAway==='home')?.team,a=list.find(x=>x.homeAway==='away')?.team;
     const forward=id(h?.id)===homeId&&id(a?.id)===awayId,reverse=id(h?.id)===awayId&&id(a?.id)===homeId;
     if(!normalized||!id(normalized.espn_id)||seen.has(normalized.espn_id)||(!forward&&!reverse)||normalized.kickoff_ms>=Math.min(Date.now(),Date.parse(f.match_date))||!exact(h,forward?f.home_team:f.away_team)||!exact(a,forward?f.away_team:f.home_team))continue;
     seen.add(normalized.espn_id);
     const detail=await get('espn','/apis/site/v2/sports/soccer/all/summary?event='+normalized.espn_id);
     const verified=verifyEspnHistoricalMeeting(detail.data,{id:normalized.espn_id,date:normalized.kickoff_ms,homeId:id(h.id),awayId:id(a.id),home:normalized.home_team,away:normalized.away_team,league:f.league});
     if(verified)out.meetings.push(verified);
     if(out.meetings.length>=5)break;
    }
    if(out.meetings.length>=5)break;
   }
  }else out.providerReceipts.push({provider:'espn',state:r.error||'current_identity_mismatch'});
 }
 report.history.push({...out,state:out.meetings.length?'verified_history_candidate':'no_verified_meeting'});save();
}
report.summary={standingsCandidates:report.standings.filter(x=>x.state==='verified_candidate').length,standingsAlreadyAvailable:report.standings.filter(x=>x.state==='already_available').length,fixtureCandidates:report.fixtures.filter(x=>x.state==='verified_candidate').length,historyPairs:report.history.filter(x=>x.meetings.length).length,historyMatches:report.history.reduce((a,b)=>a+b.meetings.length,0),errors:report.errors.length};
save();console.log(JSON.stringify(report.summary));
