// Season-specific regulations. Never extrapolate to another edition or competition.
const EDITIONS = {
  'Champions League': {slug:'Champions-League', matches:8},
  'Europa League': {slug:'Europa-League', matches:8},
  'Europa Conference League': {slug:'Conference-League', matches:6},
};
const nextStage={ROUND_OF_16:'quarter-finals',QUARTER_FINALS:'semi-finals',SEMI_FINALS:'final',LAST_16:'quarter-finals',QUARTER_FINAL:'semi-finals',SEMI_FINAL:'final',KNOCKOUT_PHASE_PLAY_OFFS:'round of 16'};
const finalStage=new Set(['FINAL','FINALS']);
const leagueStage=new Set(['LEAGUE_STAGE','LEAGUE_PHASE']);
const normalizeStage=s=>String(s||'').toUpperCase().replace(/[\s-]+/g,'_');
const validScore=x=>Number.isSafeInteger(x)&&x>=0&&x<=99;
const time=x=>Date.parse(x);
const fullTime=new Set(['FT','FINISHED','AET']);
/** @param {any} m */
function verified(m){
  // ESPN mismatch provenance is not yet sufficient for a derived title or
  // qualification claim. Use confirmed Football-data scores only here.
  return m?.final_result_provider==='football-data' &&
    Number.isFinite(time(m.final_result_verified_at)) &&
    fullTime.has(m.status) && validScore(m.home_score) && validScore(m.away_score) &&
    m.stats?.home_penalties==null && m.stats?.away_penalties==null;
}
function edition(league,season,date){
  const e=Object.hasOwn(EDITIONS,league)?EDITIONS[league]:null;
  if(!e||season!=='2026'||!Number.isFinite(time(date))||time(date)<time('2026-07-01T00:00:00Z')||time(date)>=time('2027-07-01T00:00:00Z'))return null;
  return e;
}
const url=(e,article)=>'https://documents.uefa.com/r/Regulations-of-the-UEFA-'+e.slug+'-2026/27/Article-'+article+'-Online';
/** @param {any} fact @param {string|null} season @param {any[]} standings @param {any[]} legs */
export function competitionProgression(fact,season,standings=[],legs=[]){
 const e=edition(fact.league,season,fact.match_date);
 if(!e)return null;
 const stage=normalizeStage(fact.stage);
 const common={season:'2026/27',competition:fact.league,stage};
 if(leagueStage.has(stage)){
   const rules={...common,format:'36-club league phase',matches_per_club:e.matches,direct_round_of_16:'positions 1–8 at end of league phase',play_offs:'positions 9–24 at end of league phase',elimination:'positions 25–36 at end of league phase',rule_url:url(e,'17-Match-system-league-phase')};
   // A current table is not a completed official classification receipt.
   // Even complete-looking provider tables can lag corrections or sanctions.
   const positions=new Set(standings.map(s=>Number(s.position)));
   const complete=standings.length===36&&positions.size===36&&standings.every(s=>s.season===season&&Number.isInteger(Number(s.position))&&Number(s.position)>=1&&Number(s.position)<=36&&Number(s.played_games)===e.matches)&&new Set(standings.map(s=>s.team_id)).size===36&&standings.every(s=>s.match_group===''||s.match_group==='League Phase'||s.match_group==='League Stage');
   return {...rules,table_complete:complete,interpretation:'Explain the qualification bands conditionally; do not certify a club has qualified or been eliminated from this table alone.'};
 }
 if(finalStage.has(stage)){
   const rules={...common,format:'single-match final',rule_url:url(e,'22-Match-system-final'),interpretation:'The winner of the final wins the competition. A level score requires extra time or a shootout; do not infer a winner from a tied or unverified score.'};
   if(verified(fact)&&fact.home_score!==fact.away_score)return {...rules,confirmed_winner:fact.home_score>fact.away_score?fact.home_team:fact.away_team,outcome:'wins the competition'};
   return rules;
 }
 if(!Object.hasOwn(nextStage,stage))return null;
 const rules={...common,format:'two-leg knockout tie',next_stage:nextStage[stage],rule_url:url(e,'20-Match-system-knockout-phase'),interpretation:'Aggregate goals decide the tie; a level aggregate needs extra time and, if still level, penalties. No away-goals tiebreaker. A first-leg score alone does not establish advancement.'};
 // Match both legs by exact team pair, season and stage, with unique IDs,
 // opposite venue orientation and close dates. Never merge duplicate rows.
 if(legs.length!==2||new Set(legs.map(l=>l.id)).size!==2||!legs.some(l=>l.id===fact.id))return rules;
 const ordered=[...legs].sort((a,b)=>time(a.match_date)-time(b.match_date));
 const [first,second]=ordered;
 if(!ordered.every(l=>l.league===fact.league&&l.season===season&&normalizeStage(l.stage)===stage&&Number.isFinite(time(l.match_date))&&((l.home_team===fact.home_team&&l.away_team===fact.away_team)||(l.home_team===fact.away_team&&l.away_team===fact.home_team)))||
    first.home_team!==second.away_team||first.away_team!==second.home_team||
    time(second.match_date)<=time(first.match_date)||time(second.match_date)-time(first.match_date)>21*86400000)return rules;
 const result={...rules,leg:fact.id===first.id?1:2};
 if(!verified(first))return result;
 const homeFirst=first.home_team===fact.home_team?first.home_score:first.away_score;
 const awayFirst=first.home_team===fact.home_team?first.away_score:first.home_score;
 if(fact.id===second.id){
   const withFirst={...result,first_leg_home_team_goals:homeFirst,first_leg_away_team_goals:awayFirst,first_leg_match_id:first.id};
   if(!verified(second))return withFirst;
   const home=homeFirst+second.home_score,away=awayFirst+second.away_score;
   return {...withFirst,aggregate_home:home,aggregate_away:away,...(home!==away?{confirmed_winner:home>away?fact.home_team:fact.away_team,outcome:'advances to '+nextStage[stage]}:{})};
 }
 return result;
}
