// Selected league home tabs: always retain live matches and the user's local day.
// On a quiet day, use separately ordered nearest upcoming and completed fixtures.
// The server supplies bounded candidates; no provider requests or synthetic scores.
const live=new Set(['LIVE','IN_PLAY','IN','1H','2H','HT','HALFTIME','HALF TIME','HALF-TIME','ET','EXTRA TIME','P','PENALTIES','PAUSED','SUSPENDED']);
const scheduled=new Set(['PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TBD','TIMED','DELAYED']);
const finished=new Set(['FT','FINISHED','POST','ENDED','FULL TIME','AET','PEN','AWARDED','ABD']);
const state=m=>String(m.status||'').trim().toUpperCase();
const time=m=>Date.parse(m.match_date);
export function selectLeagueHomeMatches(rows,league,now=new Date(),utc=false){
 const start=new Date(now);if(utc)start.setUTCHours(0,0,0,0);else start.setHours(0,0,0,0);
 const end=new Date(start);if(utc)end.setUTCDate(end.getUTCDate()+1);else end.setDate(end.getDate()+1);
 const unique=[...new Map(rows.filter(m=>m.id&&m.league===league&&Number.isFinite(time(m))).map(m=>[m.id,m])).values()];
 const today=unique.filter(m=>live.has(state(m))||(time(m)>=start.getTime()&&time(m)<end.getTime()));
 today.sort((a,b)=>Number(live.has(state(b)))-Number(live.has(state(a)))||time(a)-time(b)||String(a.id).localeCompare(String(b.id)));
 if(today.length)return {rows:today.slice(0,20),mode:'today'};
 const upcoming=unique.filter(m=>scheduled.has(state(m))&&time(m)>=now.getTime()).sort((a,b)=>time(a)-time(b)).slice(0,5);
 const results=unique.filter(m=>finished.has(state(m))&&time(m)<now.getTime()&&m.home_score!=null&&m.away_score!=null).sort((a,b)=>time(b)-time(a)).slice(0,5);
 return {rows:[...upcoming,...results],mode:upcoming.length&&results.length?'both':upcoming.length?'upcoming':results.length?'results':'empty'};
}
