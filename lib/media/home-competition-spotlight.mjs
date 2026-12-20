// Only summarize an internally consistent, recent, single-table snapshot.
// Do not infer title races, form or individual performance from missing data.
function count(value) {
 if(typeof value!=='number'&&(typeof value!=='string'||!/^\d+$/.test(value.trim())))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function selectTableSpotlight(rows,now) {
 if(!Array.isArray(rows)||rows.length<2||!Number.isFinite(now?.getTime()))return null;
 const season=String(rows[0]?.season??''),group=String(rows[0]?.match_group??''),code=rows[0]?.league_code;
 if(!/^(19|20|21)\d{2}$/.test(season)||!code)return null;
 const ids=new Set(),positions=new Set();
 for(const row of rows){
  const pos=count(row.position),date=Date.parse(row.source_updated_at);
  if(String(row.season)!==season||String(row.match_group??'')!==group||row.league_code!==code||!row.team_id||ids.has(row.team_id)||pos===null||pos<1||positions.has(pos)||!Number.isFinite(date)||date>now.getTime()+300000||date<now.getTime()-36*3600000)return null;
  ids.add(row.team_id);positions.add(pos);
 }
 const first=rows.find(r=>count(r.position)===1),second=rows.find(r=>count(r.position)===2);
 if(!first||!second||!first.team_name?.trim())return null;
 const points=count(first.points),runnerPoints=count(second.points);
 if(points===null||runnerPoints===null||points<runnerPoints)return null;
 return {season,team:first.team_name,crest:first.team_crest,points,gap:points-runnerPoints};
}
export function leadingTotalLabel(rows,index) {
 if(index!==0||!Array.isArray(rows)||!rows.length||count(rows[0].value)===null||count(rows[0].value)===0)return null;
 return rows.slice(1).some(row=>count(row.value)===count(rows[0].value))?'Joint-leading total':'Leading total';
}
