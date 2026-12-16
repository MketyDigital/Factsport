import {approvedCrestSource,teamCrestUrl} from './team-crest-source.mjs';
import {sameTeamIdentity} from '../ingestion/factsport-team-identity.mjs';

// Only competition-scoped, exact team identity evidence. No fabricated IDs.
export function recoverTeamCrest(name,league,candidates){
 if(typeof name!=='string'||!name.trim()||typeof league!=='string')return null;
 const matches=candidates.filter(c=>c.league===league&&(sameTeamIdentity(name,c.team)||(c.origin==='standings'&&sameTeamIdentity(name,c.short_name)))&&approvedCrestSource(c.crest));
 const standings=matches.filter(c=>c.origin==='standings');
 if(standings.length){
  const urls=new Set(standings.map(c=>approvedCrestSource(c.crest)));
  const ids=new Set(standings.map(c=>String(c.team_id??'')).filter(Boolean));
  return urls.size===1&&ids.size<=1?[...urls][0]:null;
 }
 const urls=new Set(matches.map(c=>approvedCrestSource(c.crest)));
 return urls.size===1?[...urls][0]:null;
}
export function fillMissingMatchCrests(rows,candidates){
 return rows.map(row=>{
  const home=teamCrestUrl(row.home_logo)?row.home_logo:recoverTeamCrest(row.home_team,row.league,candidates);
  const away=teamCrestUrl(row.away_logo)?row.away_logo:recoverTeamCrest(row.away_team,row.league,candidates);
  return home===row.home_logo&&away===row.away_logo?row:{...row,home_logo:home||null,away_logo:away||null};
 });
}
