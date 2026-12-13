import policy from '../social-match-event-policy.cjs';
export const SCORER_GRACE_MS=75_000;
const {scoreOf,goalsOf,isTerminal}=policy;
const score=m=>[scoreOf(m?.home_score),scoreOf(m?.away_score)];
const key=e=>String(e?.id||e?.uid||e?.eventId||'');
const minute=e=>{
 const m=String(e?.time??e?.minute??'').match(/^(\d{1,3})(?:\+(\d{1,2}))?['’′]?$/);
 if(!m)return null;
 const n=Number(m[1])+Number(m[2]||0);
 return n<=150?n:null;
};
const player=e=>typeof e?.player==='string'&&e.player.trim().length>0&&!/^(goal confirmed|goal|unknown|match update)(\s|$)/i.test(e.player.trim());
export function scoreStep(oldMatch,newMatch){
 const a=score(oldMatch),b=score(newMatch);
 if([...a,...b].some(n=>n===null)||isTerminal(newMatch?.status))return null;
 return b[0]===a[0]+1&&b[1]===a[1]?'home':b[1]===a[1]+1&&b[0]===a[0]?'away':null;
}
function candidates(oldMatch,newMatch,side,capturedMs){
 const prior=new Set(goalsOf(oldMatch.match_events).map(key).filter(Boolean));
 const fresh=goalsOf(newMatch.match_events).filter(e=>key(e)&&!prior.has(key(e)));
 if(fresh.length!==1)return null;
 const e=fresh[0],m=minute(e),kickoff=Date.parse(newMatch.match_date||'');
 const team=e.team;
 const own=/own goal/i.test(String(e.text||''));
 const credited=own?(team==='home'?'away':team==='away'?'home':''):team;
 if(!player(e)||credited!==side||m===null||!Number.isFinite(kickoff))return null;
 // First/second-half stoppage estimates are deliberately loose. A unique
 // canonical goal, correct credited side and unchanged score are mandatory.
 const elapsed=m+(m>45?15:0);
 const age=capturedMs-(kickoff+elapsed*60_000);
 return Math.abs(age)<=20*60_000?e:null;
}
export function needsDelayedScorer(oldMatch,newMatch,capturedMs){
 const side=scoreStep(oldMatch,newMatch);
 return !!side&&!candidates(oldMatch,newMatch,side,capturedMs);
}
// Bounded ordered lookahead of already-committed transitions only. Never
// use a later score, a terminal snapshot or a goal from the other team.
export function enrichDelayedScorer(oldMatch,newMatch,capturedMs,later){
 const side=scoreStep(oldMatch,newMatch);
 if(!side)return {match:newMatch,resolved:true};
 const direct=candidates(oldMatch,newMatch,side,capturedMs);
 if(direct)return {match:newMatch,resolved:true};
 const priorGoals=goalsOf(oldMatch.match_events);
 const freshGoals=new Set(goalsOf(newMatch.match_events));
 const fallback={...newMatch,match_events:[...(Array.isArray(newMatch.match_events)?newMatch.match_events:[]).filter(e=>!freshGoals.has(e)),...priorGoals]};
 const target=score(newMatch);
 for(const row of later){
  const t=Date.parse(row.captured_at),next=typeof row.new_snapshot==='string'?JSON.parse(row.new_snapshot):row.new_snapshot;
  if(!Number.isFinite(t)||t<capturedMs||t>capturedMs+SCORER_GRACE_MS||!next||next.id!==newMatch.id)break;
  const s=score(next);
  if(s[0]!==target[0]||s[1]!==target[1]||isTerminal(next.status))return {match:fallback,resolved:true};
  const e=candidates(oldMatch,next,side,capturedMs);
  if(e)return {match:{...newMatch,match_events:[...fallback.match_events,e]},resolved:true};
 }
 return {match:fallback,resolved:false};
}
