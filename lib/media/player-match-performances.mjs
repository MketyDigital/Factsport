// M441: exact completed-match player statistics, never season totals or fan ratings.
import {summaryCrestEvidence} from '../ingestion/factsport-espn-crest-repair.mjs';
export const PLAYER_MATCH_FIELDS=[
 {key:'totalGoals',label:'Goals',short:'G'},
 {key:'goalAssists',label:'Assists',short:'A'},
 {key:'totalShots',label:'Shots',short:'SH'},
 {key:'shotsOnTarget',label:'Shots on target',short:'SOT'},
 {key:'foulsCommitted',label:'Fouls committed',short:'FC'},
 {key:'foulsSuffered',label:'Fouls suffered',short:'FS'},
 {key:'yellowCards',label:'Yellow cards',short:'YC'},
 {key:'redCards',label:'Red cards',short:'RC'},
 {key:'ownGoals',label:'Own goals',short:'OG'},
 {key:'saves',label:'Saves',short:'SV'},
 {key:'goalsConceded',label:'Goals conceded',short:'GC'},
 {key:'shotsFaced',label:'Shots faced',short:'SF'},
 {key:'subIns',label:'Substitute appearances',short:'SUB'},
];
const id=v=>typeof v==='string'&&/^\d{1,24}$/.test(v)?v:typeof v==='number'&&Number.isSafeInteger(v)&&v>0?String(v):null;
const clean=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const count=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1000?v:null;
const fields=new Set(['appearances',...PLAYER_MATCH_FIELDS.map(x=>x.key)]);
const completed=new Set(['STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_END_OF_EXTRATIME','STATUS_FINAL_PEN','STATUS_FINAL_PENALTIES']);
function normalizeStats(raw){
 if(!Array.isArray(raw)||raw.length>60)return null;
 const stats={},seen=new Set();
 for(const s of raw){
  if(!fields.has(s?.name))continue;
  if(seen.has(s.name))return null;
  seen.add(s.name);
  const value=count(s.value);
  if(value!==null)stats[s.name]=value;
 }
 // ESPN's explicit appearance flag distinguishes unused bench players.
 // Reject season aggregates and missing participation rather than guessing.
 if(stats.appearances!==1||Object.keys(stats).length<2||stats.subIns>1)return null;
 delete stats.appearances;
 return stats;
}
export function normalizePlayerMatchPerformances(raw,fixture){
 if(!summaryCrestEvidence(fixture,raw))return null;
 const comp=raw.header.competitions[0],status=comp.status?.type;
 if(status?.completed!==true||!completed.has(status.name))return null;
 const rosters=raw.rosters;
 if(!Array.isArray(rosters)||rosters.length!==2)return null;
 const result={source:'espn-completed-match',eventId:String(fixture.espn_id),home:[],away:[]};
 const allIds=new Set();
 for(const side of ['home','away']){
  const teamId=id(comp.competitors.find(c=>c.homeAway===side)?.team?.id);
  const groups=rosters.filter(r=>id(r?.team?.id)===teamId);
  if(!teamId||groups.length!==1)return null;
  const rows=groups[0].roster;
  if(!Array.isArray(rows)||!rows.length||rows.length>50)return null;
  for(const p of rows){
   const athleteId=id(p?.athlete?.id);
   if(!athleteId||allIds.has(athleteId))return null;
   allIds.add(athleteId);
   const name=clean(p.athlete.displayName||p.athlete.fullName,150);
   const stats=normalizeStats(p.stats);
   if(!name||!stats)continue;
   const position=clean(p.position?.abbreviation,20);
   // Keep goalkeeper-only figures off outfield rows unless explicitly positive.
   if(!['G','GK'].includes(position??'')){
    for(const k of ['saves','goalsConceded','shotsFaced'])if(stats[k]===0)delete stats[k];
   }
   if(!Object.keys(stats).length)continue;
   result[side].push({playerId:'espn-'+athleteId,teamId:'espn-'+teamId,name,number:clean(p.jersey,12),position,starter:typeof p.starter==='boolean'?p.starter:null,stats});
  }
 }
 return result.home.length||result.away.length?result:null;
}
