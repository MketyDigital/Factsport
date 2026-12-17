// Shared match boxscore mapping. Preserve provider zeroes and omit unknowns.
// Only the ordered, verified home/away IDs may contribute statistics.
/** @type {Array<[string, string, string, string[], boolean]>} */
const definitions=[
 ['possession','Possession','Overview',['possessionPct'],true],
 ['shots','Total shots','Attack',['totalShots'],false],
 ['shotsOnTarget','Shots on target','Attack',['shotsOnTarget'],false],
 ['shotsOffTarget','Shots off target','Attack',['shotsOffTarget'],false],
 ['blockedShots','Blocked shots','Attack',['blockedShots'],false],
 ['shotPct','Shot accuracy','Attack',['shotPct'],true],
 ['corners','Corners','Attack',['wonCorners'],false],
 ['offsides','Offsides','Attack',['offsides'],false],
 ['penaltyKickGoals','Penalty goals','Attack',['penaltyKickGoals'],false],
 ['penaltyKickShots','Penalty attempts','Attack',['penaltyKickShots'],false],
 ['totalPasses','Total passes','Passing',['totalPasses'],false],
 ['accuratePasses','Accurate passes','Passing',['accuratePasses'],false],
 ['passPct','Pass accuracy','Passing',['passPct'],true],
 ['totalCrosses','Crosses','Passing',['totalCrosses'],false],
 ['accurateCrosses','Accurate crosses','Passing',['accurateCrosses'],false],
 ['crossPct','Cross accuracy','Passing',['crossPct'],true],
 ['totalLongBalls','Long balls','Passing',['totalLongBalls'],false],
 ['accurateLongBalls','Accurate long balls','Passing',['accurateLongBalls'],false],
 ['longballPct','Long-ball accuracy','Passing',['longballPct'],true],
 ['saves','Saves','Defence',['saves'],false],
 ['totalTackles','Tackles','Defence',['totalTackles'],false],
 ['effectiveTackles','Successful tackles','Defence',['effectiveTackles'],false],
 ['tacklePct','Tackle success','Defence',['tacklePct'],true],
 ['interceptions','Interceptions','Defence',['interceptions'],false],
 ['totalClearance','Clearances','Defence',['totalClearance'],false],
 ['effectiveClearance','Effective clearances','Defence',['effectiveClearance'],false],
 ['fouls','Fouls','Discipline',['foulsCommitted'],false],
 ['yellowCards','Yellow cards','Discipline',['yellowCards'],false],
 ['redCards','Red cards','Discipline',['redCards'],false],
];
export const MATCH_STAT_DEFINITIONS=definitions.map(([key,label,group,aliases,percent])=>({key,label,group,aliases,percent}));
export function validMatchStat(value,percent=false){
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const s=String(value).trim();
 if(!/^\d+(?:\.\d+)?%?$/.test(s))return null;
 const n=Number(s.replace('%',''));
 if(!Number.isFinite(n)||n<0||n>1000000||percent&&n>100||!percent&&(!Number.isInteger(n)||s.endsWith('%')))return null;
 return percent?n+'%':String(n);
}
export function normalizeTeamMatchStats(teams,homeId,awayId,phase){
 const result={home:{},away:{}};
 if(!homeId||!awayId||homeId===awayId||!Array.isArray(teams)||phase==='pre')return result;
 for(const [side,id] of [['home',homeId],['away',awayId]]){
  const rows=teams.filter(t=>String(t?.team?.id??'')===String(id));
  if(rows.length!==1||!Array.isArray(rows[0].statistics))continue;
  const raw=rows[0].statistics;
  for(const d of MATCH_STAT_DEFINITIONS){
   const matches=raw.filter(s=>d.aliases.includes(s?.name));
   if(matches.length!==1)continue;
   const v=validMatchStat(matches[0].displayValue??matches[0].value,d.percent);
   if(v!==null)result[side][d.key]=v;
  }
  // A shotsSummary string can be formatted "12(5)"; never treat it as total.
  if(result[side].shots===undefined){
   const summaries=raw.filter(s=>s?.name==='shotsSummary');
   if(summaries.length===1){const v=validMatchStat(summaries[0].displayValue??summaries[0].value);if(v!==null)result[side].shots=v;}
  }
 }
 return result;
}
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
// Empty or partial snapshots may not erase earlier known statistics.
export function mergeMatchStats(previous,incoming){
 const a=obj(previous),b=obj(incoming),out={...a};
 for(const [k,v] of Object.entries(b))if(k!=='home'&&k!=='away'&&v!==null&&v!==undefined)out[k]=v;
 for(const side of ['home','away']){
  const current={...obj(a[side])};
  for(const [k,v] of Object.entries(obj(b[side])))if(v!==null&&v!==undefined&&v!=='')current[k]=v;
  if(Object.keys(current).length||side in a||side in b)out[side]=current;
 }
 return out;
}
