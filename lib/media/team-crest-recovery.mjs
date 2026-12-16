import {approvedCrestSource,teamCrestUrl} from './team-crest-source.mjs';
import {sameTeamIdentity} from '../ingestion/factsport-team-identity.mjs';

// Domestic cups share the domestic football pyramid, not arbitrary global clubs.
const DOMESTIC=Object.freeze({
 'FA Cup':['Premier League','Championship'],
 'Carabao Cup':['Premier League','Championship'],
 'Copa del Rey':['La Liga'],
 'Coppa Italia':['Serie A'],
 'Coupe de France':['Ligue 1'],
 'DFB-Pokal':['Bundesliga']
});
export const crestEvidenceLeagues=league=>[league,...(DOMESTIC[league]||[])];
// Prefer the exact competition; fall back only to its explicitly related leagues.

export function recoverTeamCrest(name,league,candidates){
 if(typeof name!=='string'||!name.trim()||typeof league!=='string')return null;
 const eligible=candidates.filter(c=>crestEvidenceLeagues(league).includes(c.league)&&(sameTeamIdentity(name,c.team)||(c.origin==='standings'&&sameTeamIdentity(name,c.short_name)))&&approvedCrestSource(c.crest));
 const exact=eligible.filter(c=>c.league===league);
 const matches=exact.length?exact:eligible;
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
