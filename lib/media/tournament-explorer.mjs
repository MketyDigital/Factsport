// Only recorded, explicitly supplied competition stages and editions.
export const KNOCKOUT_STAGE_ORDER=['PRELIMINARY_ROUND','QUALIFYING_ROUND','ROUND_1','ROUND_2','ROUND_3','ROUND_4','ROUND_5','ROUND_OF_128','ROUND_OF_64','ROUND_OF_32','KNOCKOUT_PHASE_PLAY_OFFS','ROUND_OF_16','QUARTER_FINALS','SEMI_FINALS','THIRD_PLACE','FINAL'];
export const STAGE_LABELS={PRELIMINARY_ROUND:'Preliminary round',QUALIFYING_ROUND:'Qualifying round',ROUND_1:'Round 1',ROUND_2:'Round 2',ROUND_3:'Round 3',ROUND_4:'Round 4',ROUND_5:'Round 5',ROUND_OF_128:'Round of 128',ROUND_OF_64:'Round of 64',ROUND_OF_32:'Round of 32',KNOCKOUT_PHASE_PLAY_OFFS:'Knockout play-offs',ROUND_OF_16:'Round of 16',QUARTER_FINALS:'Quarter-finals',SEMI_FINALS:'Semi-finals',THIRD_PLACE:'Third-place match',FINAL:'Final',GROUP_STAGE:'Group stage',LEAGUE_STAGE:'League phase',REGULAR_SEASON:'Regular season'};
/** @param {unknown} stage */
export function normalizeCompetitionStage(stage){
 const s=String(stage||'').trim().toUpperCase().replace(/[\s-]+/g,'_');
 if(/^(?:LEAGUE_PHASE|LEAGUE_STAGE)$/.test(s))return 'LEAGUE_STAGE';
 if(/^(?:KNOCKOUT_PHASE_PLAY_OFFS|KNOCKOUT_PHASE_PLAYOFFS|KNOCKOUT_ROUND_PLAY_OFFS|KNOCKOUT_ROUND_PLAYOFFS)$/.test(s))return 'KNOCKOUT_PHASE_PLAY_OFFS';
 if(/^(?:THIRD_PLACE|THIRD_PLACE_MATCH|3RD_PLACE|THIRD_PLACE_PLAY_OFF)$/.test(s))return 'THIRD_PLACE';
 if(/^(?:QUARTER_FINALS?|QUARTERFINALS?|LAST_8|QF|1\/4)$/.test(s))return 'QUARTER_FINALS';
 if(/^(?:SEMI_FINALS?|SEMIFINALS?|LAST_4|SF|1\/2)$/.test(s))return 'SEMI_FINALS';
 if(/^(?:FINAL|FINALS)$/.test(s))return 'FINAL';
 for(const count of [128,64,32,16])if(s==='LAST_'+count||s==='ROUND_OF_'+count)return 'ROUND_OF_'+count;
 if(s==='1/16'||s==='16TH_FINALS')return 'ROUND_OF_32';
 if(s==='1/8'||s==='8TH_FINALS')return 'ROUND_OF_16';
 const round=/^(?:ROUND_|ROUND)([1-5])$/.exec(s);
 if(round)return 'ROUND_'+round[1];
 return s;
}
/** @param {unknown} season */
export const recordedEdition=season=>typeof season==='string'&&/^(?:19|20|21)\d{2}$/.test(season)?season:'unknown';
/** @param {any} match */
export function recordedMatchWinner(match){
 if(!['FT','FINISHED','AET'].includes(match.status)||!['espn','football-data'].includes(match.final_result_provider)||!Number.isFinite(Date.parse(match.final_result_verified_at||''))||!Number.isSafeInteger(match.home_score)||!Number.isSafeInteger(match.away_score)||match.home_score<0||match.away_score<0)return null;
 return match.home_score>match.away_score?'home':match.away_score>match.home_score?'away':null;
}

/** Summarize only the selected edition's recorded matches. Never infer a full
 * competition total from a partial fixture feed, or count shootout penalties
 * as match goals. Goals use independently verified non-awarded final scores.
 * @param {any[]} matches @param {string} edition @param {number} now
 */
export function summarizeRecordedCompetition(matches,edition,now=Date.now()){
 const rows=[],ids=new Set();
 for(const row of Array.isArray(matches)?matches:[]){
  if(!row||recordedEdition(row.season)!==edition||typeof row.id!=='string'||!row.id||ids.has(row.id))continue;
  ids.add(row.id);rows.push(row);
 }
 const final=new Set(['FT','FINISHED','POST','ENDED','FULL TIME','AET','PEN','AWARDED','ABD']);
 const live=new Set(['LIVE','IN_PLAY','IN','1H','2H','HT','HALFTIME','HALF TIME','HALF-TIME','ET','EXTRA TIME','P','PENALTIES','PAUSED','SUSPENDED']);
 const scheduled=new Set(['PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED']);
 const status=m=>String(m.status||'').trim().toUpperCase();
 const validScore=n=>Number.isSafeInteger(n)&&n>=0&&n<=99;
 const finished=rows.filter(m=>final.has(status(m)));
 const verified=finished.filter(m=>['FT','FINISHED','AET'].includes(status(m))&&['espn','football-data'].includes(m.final_result_provider)&&Number.isFinite(Date.parse(m.final_result_verified_at||''))&&validScore(m.home_score)&&validScore(m.away_score));
 const goals=verified.length?verified.reduce((n,m)=>n+m.home_score+m.away_score,0):null;
 return {
  recorded:rows.length,completed:finished.length,live:rows.filter(m=>live.has(status(m))).length,
  upcoming:rows.filter(m=>scheduled.has(status(m))&&Number.isFinite(Date.parse(m.match_date))&&Date.parse(m.match_date)>=now).length,
  verifiedResults:verified.length,goals,goalsPerMatch:goals===null?null:goals/verified.length,
  draws:verified.length?verified.filter(m=>m.home_score===m.away_score).length:null,
  cleanSheets:verified.length?verified.reduce((n,m)=>n+Number(m.home_score===0)+Number(m.away_score===0),0):null,
 };
}
