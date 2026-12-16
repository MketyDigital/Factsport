// Read-only ESPN supplement; strict identity checks and bounded evidence.
import { sameTeamIdentity } from '../ingestion/factsport-team-identity.mjs';
const ID=/^\d{1,24}$/;
const id=v=>typeof v==='string'||typeof v==='number'?String(v):'';
const score=v=>(typeof v==='number'||(typeof v==='string'&&/^\d{1,2}$/.test(v)))&&Number.isSafeInteger(Number(v))&&Number(v)>=0&&Number(v)<=99?Number(v):null;
const names=t=>[t?.displayName,t?.shortDisplayName,t?.name,t?.shortName].filter(v=>typeof v==='string'&&v.trim());
const text=(v,max=150)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const kickoff=v=>typeof v==='string'?Date.parse(v):NaN;
const statusName=s=>String(s?.type?.name||s?.name||'').toUpperCase();
const explicitFinal=s=>['STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_END_OF_EXTRATIME'].includes(statusName(s)) && (s?.type?.completed===true||s?.completed===true);
const allowedHistorical=(s)=>explicitFinal(s)&&!/PEN|SHOOTOUT|AWARD|ABANDON|CANCEL/.test(statusName(s));
/** @param {any} raw @param {{espn_id:string,home_team:string,away_team:string,match_date:string}} fixture */
export function normalizeEspnEditorialSupplement(raw,fixture){
  if(!ID.test(fixture.espn_id)||!raw||typeof raw!=='object')return null;
  const header=raw.header,comp=header?.competitions?.[0];
  if(!comp||id(comp.id||header.id)!==fixture.espn_id||(header.id!=null&&id(header.id)!==fixture.espn_id))return null;
  if(!Number.isFinite(kickoff(comp.date))||Math.abs(kickoff(comp.date)-kickoff(fixture.match_date))>3*3600000)return null;
  const competitors=Array.isArray(comp.competitors)?comp.competitors:[];
  const home=competitors.find(c=>c?.homeAway==='home'),away=competitors.find(c=>c?.homeAway==='away');
  const hi=id(home?.team?.id),ai=id(away?.team?.id);
  if(!ID.test(hi)||!ID.test(ai)||hi===ai||!names(home.team).some(name=>sameTeamIdentity(name,fixture.home_team))||!names(away.team).some(name=>sameTeamIdentity(name,fixture.away_team)))return null;
  const lineups={home:[],away:[],formations:{}};
  const rosters=raw.boxscore?.rosters||raw.boxscore?.players||raw.rosters||raw.boxscore?.teams;
  if(Array.isArray(rosters)&&rosters.length<=8){
    for(const roster of rosters){
      const tid=id(roster?.team?.id);
      const side=tid===hi?'home':tid===ai?'away':null;
      if(!side)continue;
      const players=roster.athletes||roster.roster||roster.statistics?.[0]?.athletes;
      if(!Array.isArray(players)||players.length>50)continue;
      const normalized=players.flatMap(p=>{
        const name=text(p?.athlete?.displayName||p?.athlete?.fullName);
        if(!name)return [];
        const starter=typeof p.starter==='boolean'?p.starter:null;
        return [{name,number:text(String(p.jersey??''),12),position:text(p.position?.abbreviation,20),is_starter:starter}];
      });
      if(normalized.length)lineups[side]=normalized;
      const formation=text(roster.formation,30);
      if(formation)lineups.formations[side]=formation;
    }
  }
  const officials=raw.gameInfo?.officials;
  const referees=Array.isArray(officials)&&officials.length<=20?[...new Set(officials.map(o=>text(o?.displayName||o?.fullName)).filter(Boolean))]:[];
  const rows=[],seen=new Set();
  const games=historicalGames(raw);
  if(Array.isArray(games)&&games.length<=50){
    for(const g of games){
      const gid=id(g?.id??g?.gameId??g?.eventId),gh=id(g?.homeTeam?.id??g?.homeTeam?.team?.id),ga=id(g?.awayTeam?.id??g?.awayTeam?.team?.id);
      const forward=gh===hi&&ga===ai,reverse=gh===ai&&ga===hi;
      const date=kickoff(g?.date),hs=score(g?.homeTeam?.score),as=score(g?.awayTeam?.score);
      if(!ID.test(gid)||gid===fixture.espn_id||seen.has(gid)||(!forward&&!reverse)||!Number.isFinite(date)||date>=Math.min(kickoff(fixture.match_date),Date.now())||hs===null||as===null||!allowedHistorical(g?.status))continue;
      // Exclude explicit penalty scores even if the label is generic.
      if(g.homeTeam?.shootoutScore!=null||g.awayTeam?.shootoutScore!=null)continue;
      seen.add(gid);
      rows.push({id:'espn-'+gid,espn_id:gid,league:text(g.league?.name||g.league?.displayName)||'Competition not supplied',home_team:forward?fixture.home_team:fixture.away_team,away_team:forward?fixture.away_team:fixture.home_team,home_score:hs,away_score:as,status:statusName(g.status).includes('AET')||statusName(g.status).includes('EXTRATIME')?'AET':'FT',match_date:new Date(date).toISOString(),final_result_provider:'espn',provider_evidence:'espn-explicit-completed-final'});
    }
  }
  // Do not invent a historical observation timestamp. Explicit provider final
  // status is a distinct evidence class, not a canonical verification receipt.
  return {source:'espn-linked-summary',lineups,referees,historicalRows:rows};
}
/** @param {any[]} canonical @param {any[]} historical */
export function mergeVerifiedMeetingRows(canonical,historical){
  const rows=[...canonical];
  for(const h of historical){
    const overlap=rows.some(r=>(r.espn_id&&String(r.espn_id)===h.espn_id)||
      (sameTeamIdentity(r.home_team,h.home_team)&&sameTeamIdentity(r.away_team,h.away_team)&&Math.abs(Date.parse(r.match_date)-Date.parse(h.match_date))<3*3600000));
    if(!overlap)rows.push(h);
  }
  return rows;
}

// ESPN may list previous games without a completed status. Such records are
// discovery evidence only; fetch each exact historical event to prove the result.
function historicalGames(raw){
 const h=raw?.headToHead;
 const lists=Array.isArray(h)?h.map(g=>g?.games):[h?.games];
 return lists.flatMap(g=>Array.isArray(g)&&g.length<=50?g:[]).slice(0,50);
}
export function discoverEspnMeetingCandidates(raw,fixture){
 if(!normalizeEspnEditorialSupplement(raw,fixture))return [];
 const competitors=raw.header.competitions[0].competitors;
 const hi=id(competitors.find(c=>c.homeAway==='home')?.team?.id),ai=id(competitors.find(c=>c.homeAway==='away')?.team?.id);
 const seen=new Set();
 return historicalGames(raw).flatMap(g=>{
  const gid=id(g?.id??g?.gameId??g?.eventId),gh=id(g?.homeTeam?.id??g?.homeTeam?.team?.id),ga=id(g?.awayTeam?.id??g?.awayTeam?.team?.id);
  const forward=gh===hi&&ga===ai,reverse=gh===ai&&ga===hi,date=kickoff(g?.date);
  if(!ID.test(gid)||gid===fixture.espn_id||seen.has(gid)||(!forward&&!reverse)||!Number.isFinite(date)||date>=Math.min(kickoff(fixture.match_date),Date.now()))return [];
  seen.add(gid);
  return [{id:gid,homeId:gh,awayId:ga,home:forward?fixture.home_team:fixture.away_team,away:forward?fixture.away_team:fixture.home_team,date,league:text(g.league?.name||g.league?.displayName)||'Competition not supplied'}];
 }).sort((a,b)=>b.date-a.date).slice(0,5);
}
export function verifyEspnHistoricalMeeting(raw,candidate){
 const header=raw?.header,comp=header?.competitions?.[0];
 if(!comp||id(comp.id||header.id)!==candidate.id||(header.id!=null&&id(header.id)!==candidate.id))return null;
 const date=kickoff(comp.date);
 if(!Number.isFinite(date)||Math.abs(date-candidate.date)>3*3600000||date>=Date.now()||!allowedHistorical(comp.status||header.status))return null;
 const list=Array.isArray(comp.competitors)?comp.competitors:[];
 const homes=list.filter(c=>c?.homeAway==='home'),aways=list.filter(c=>c?.homeAway==='away');
 if(homes.length!==1||aways.length!==1)return null;
 const h=homes[0],a=aways[0],hs=score(h.score),as=score(a.score);
 if(id(h.team?.id)!==candidate.homeId||id(a.team?.id)!==candidate.awayId||!names(h.team).some(n=>sameTeamIdentity(n,candidate.home))||!names(a.team).some(n=>sameTeamIdentity(n,candidate.away))||hs===null||as===null||h.shootoutScore!=null||a.shootoutScore!=null)return null;
 const status=statusName(comp.status||header.status);
 return {id:'espn-'+candidate.id,espn_id:candidate.id,league:candidate.league,home_team:candidate.home,away_team:candidate.away,home_score:hs,away_score:as,status:status.includes('AET')||status.includes('EXTRATIME')?'AET':'FT',match_date:new Date(date).toISOString(),final_result_provider:'espn',provider_evidence:'espn-explicit-completed-final'};
}
