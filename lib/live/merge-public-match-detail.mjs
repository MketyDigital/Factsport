import { mergeMatchStats } from './match-statistics.mjs';
import policy from '../social-match-event-policy.cjs';
import {normalizeMatchClock} from './public-match-clock.mjs';
const {scoreOf,goalsOf,creditedGoalSide}=policy;
const terminal=new Set(['FT','FINISHED','POST','ENDED','FULL TIME','AET','PEN','AWARDED','ABD']);
const scheduled=new Set(['SCHEDULED','TIMED','PRE_MATCH','PRE','NS','UPCOMING','TBD']);
const status=v=>String(v||'').trim().toUpperCase();
const eventsOf=v=>Array.isArray(v?.match_events)?v.match_events:Array.isArray(v?.events)?v.events:undefined;
const key=e=>String(e?.id||e?.uid||e?.eventId||[e?.type,e?.team,e?.time,e?.player,e?.text].join('|'));
// A scoreboard-only frame carries no detail. Empty commentary is also common
// in provider responses. Preserve known events unless scores contradict them.
export function mergePublicMatchDetail(previous,incoming){
 if(!incoming||incoming.error||!previous)return previous;
 if(incoming.id&&previous.id&&String(incoming.id)!==String(previous.id))return previous;
 const oldStatus=status(previous.status),nextStatus=status(incoming.status);
 if(nextStatus==='UNKNOWN')return previous;
 if((terminal.has(oldStatus)&&nextStatus&&!terminal.has(nextStatus))||
    (!scheduled.has(oldStatus)&&oldStatus&&!['POSTPONED','RESCHEDULED','CANCELLED','CANCELED','UNKNOWN'].includes(oldStatus)&&scheduled.has(nextStatus)))return previous;
 const oldAt=Date.parse(previous.source_updated_at||'');
 const newAt=Date.parse(incoming.source_updated_at||incoming.observedAt||'');
 const priorObserved=Date.parse(previous.observedAt||'');
 const isCanonicalRecovery=incoming.source==='postgres_snapshot'&&Number.isFinite(newAt)&&(!Number.isFinite(oldAt)||newAt>oldAt)&&previous.source!=='espn_fast';
 if(Number.isFinite(newAt)&&((Number.isFinite(oldAt)&&newAt<oldAt)||(Number.isFinite(priorObserved)&&newAt<priorObserved&&!isCanonicalRecovery&&!(terminal.has(nextStatus)&&incoming.final_result_verified_at))))return previous;
 const oldHome=scoreOf(previous.home_score),oldAway=scoreOf(previous.away_score);
 const nextHome=scoreOf(incoming.home_score),nextAway=scoreOf(incoming.away_score);
 const complete=nextHome!==null&&nextAway!==null;
 const home=complete?nextHome:oldHome,away=complete?nextAway:oldAway;
 const oldEvents=eventsOf(previous)||[],newEvents=eventsOf(incoming);
 const decreasedHome=home!==null&&oldHome!==null&&home<oldHome;
 const decreasedAway=away!==null&&oldAway!==null&&away<oldAway;
 const corrected=decreasedHome||decreasedAway;
 let merged=oldEvents;
 if(newEvents?.length){
   const map=new Map(oldEvents.map(e=>[key(e),e]));
   for(const e of newEvents)map.set(key(e),e);
   merged=Array.from(map.values());
   // An explicitly corrected score plus detailed events may identify the
   // removed goal. Do not restore old goal records for the corrected side.
   if(corrected){
     const supplied=new Set(newEvents.map(key));
     merged=merged.filter(e=>!goalsOf([e]).length||supplied.has(key(e))||!(creditedGoalSide(e)==='home'&&decreasedHome||creditedGoalSide(e)==='away'&&decreasedAway));
   }
 }
 // If correction arrives before commentary, don't guess which goal was
 // overturned. Suppress the affected scorer list until details reconcile.
 for(const [side,score] of [['home',home],['away',away]]){
   if(score!==null&&goalsOf(merged).filter(e=>creditedGoalSide(e)===side).length>score){
     merged=merged.filter(e=>!goalsOf([e]).length||creditedGoalSide(e)!==side);
   }
 }
 const nextClock=normalizeMatchClock(incoming.displayClock);
 const clockObservedAt=nextClock?(incoming.observedAt??incoming.source_updated_at??null):(previous.clockObservedAt??previous.observedAt??null);
 return {...previous,status:nextStatus?incoming.status:previous.status,
   home_score:home,away_score:away,
   displayClock:nextClock||previous.displayClock,
   clockObservedAt,
   source:incoming.source??previous.source,stale:incoming.stale===true,
   observedAt:incoming.observedAt??incoming.source_updated_at??previous.observedAt,
   source_updated_at:incoming.source_updated_at??previous.source_updated_at,
   final_result_provider:incoming.final_result_provider??previous.final_result_provider,
   final_result_verified_at:incoming.final_result_verified_at??previous.final_result_verified_at,
   stats:mergeMatchStats(previous.stats,incoming.stats),
   lineups:incoming.lineups?.home?.length>0?incoming.lineups:previous.lineups,
   events:merged,match_events:merged,
   referees:incoming.referees?.length?incoming.referees:previous.referees
 };
}
