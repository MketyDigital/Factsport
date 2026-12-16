import {approvedCrestSource,teamCrestUrl} from './team-crest-source.mjs';
import {sameTeamIdentity} from '../ingestion/factsport-team-identity.mjs';
import {reviewedCupCrest,reviewedCupCrestUrl} from '../ingestion/factsport-reviewed-cup-crests.mjs';

// Competition is evidence of identity, not the owner of the club's crest.
// Keep domestic countries and national teams distinct.
const DOMESTIC=[
 ['Premier League','Championship','FA Cup','Carabao Cup'],
 ['La Liga','Copa del Rey'],['Serie A','Coppa Italia'],
 ['Ligue 1','Coupe de France'],['Bundesliga','DFB-Pokal'],
 ['Primeira Liga'],['Eredivisie']
];
const UEFA=['Champions League','Europa League','Europa Conference League'];
const EUROPE=[...DOMESTIC.flat(),...UEFA];
const NATIONAL=['World Cup','Euros','Copa America','AFCON','International Friendlies','UEFA Nations League','CONCACAF Nations League','World Cup Qualifiers (CONMEBOL)','World Cup Qualifiers (UEFA)','World Cup Qualifiers (AFC)','World Cup Qualifiers (CONCACAF)','AFCON Qualifiers'];
const group=league=>DOMESTIC.findIndex(g=>g.includes(league));
export const crestEvidenceLeagues=league=>EUROPE.includes(league)?[league,...EUROPE.filter(l=>l!==league)]:NATIONAL.includes(league)?[league,...NATIONAL.filter(l=>l!==league)]:[league];
function accepted(c){
 return approvedCrestSource(c.crest)||(
  reviewedCupCrestUrl(c.crest)&&reviewedCupCrest({league:'Copa del Rey',home_team:c.team},'home')===c.crest?c.crest:null);
}
function selectCrest(matches){
 if(!matches.length)return null;
 const standings=matches.filter(c=>c.origin==='standings');
 const ids=new Set(standings.map(c=>String(c.team_id??'')).filter(Boolean));
 if(ids.size>1)return null;
 const urls=[...new Set((standings.length?standings:matches).map(accepted).filter(Boolean))];
 if(urls.length===1)return urls[0];
 const fd=urls.filter(u=>u.startsWith('https://crests.football-data.org/'));
 const espn=urls.filter(u=>u.startsWith('https://a.espncdn.com/'));
 return fd.length===1&&espn.length===1&&urls.length===2?fd[0]:null;
}
export function recoverTeamCrest(name,league,candidates){
 if(typeof name!=='string'||!name.trim()||typeof league!=='string')return null;
 const eligible=candidates.filter(c=>crestEvidenceLeagues(league).includes(c.league)&&(sameTeamIdentity(name,c.team)||(c.origin==='standings'&&sameTeamIdentity(name,c.short_name)))&&accepted(c));
 const exact=eligible.filter(c=>c.league===league);
 if(exact.length)return selectCrest(exact);
 const domestic=group(league);
 if(domestic>=0){
  const local=eligible.filter(c=>group(c.league)===domestic);
  if(local.length)return selectCrest(local);
  if(eligible.some(c=>group(c.league)>=0&&group(c.league)!==domestic))return null;
  return selectCrest(eligible.filter(c=>UEFA.includes(c.league)));
 }
 if(UEFA.includes(league)){
  const countries=new Set(eligible.map(c=>group(c.league)).filter(i=>i>=0));
  if(countries.size>1)return null;
 }
 return selectCrest(eligible);
}
export function fillMissingMatchCrests(rows,candidates){
 return rows.map(row=>{
  const home=teamCrestUrl(row.home_logo)?row.home_logo:recoverTeamCrest(row.home_team,row.league,candidates);
  const away=teamCrestUrl(row.away_logo)?row.away_logo:recoverTeamCrest(row.away_team,row.league,candidates);
  return home===row.home_logo&&away===row.away_logo?row:{...row,home_logo:home||null,away_logo:away||null};
 });
}
