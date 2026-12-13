import test from 'node:test';
import assert from 'node:assert/strict';
import {needsDelayedScorer,enrichDelayedScorer,SCORER_GRACE_MS} from '../lib/media/delayed-scorer.mjs';
import policy from '../lib/social-match-event-policy.cjs';
const t=Date.parse('2026-12-13T12:12:00Z');
const old={id:'match',status:'LIVE',match_date:'2026-12-13T12:00:00Z',home_score:0,away_score:0,match_events:[]};
const score={...old,home_score:1};
const goal={id:'fresh',type:'goal',text:'Goal',player:'New scorer',team:'home',time:'12'};
const row=(m,delay=30_000)=>({new_snapshot:JSON.stringify(m),captured_at:new Date(t+delay).toISOString()});
test('late commentary enriches only the same score with a unique credited-side goal',()=>{
 assert.equal(needsDelayedScorer(old,score,t),true);
 const result=enrichDelayedScorer(old,score,t,[row({...score,match_events:[goal]})]);
 assert.equal(result.resolved,true);
 assert.match(policy.detectMatchSocialEvent({oldMatch:old,newMatch:result.match,nowMs:t}).details.scorer,/New scorer/);
 assert.equal(needsDelayedScorer(old,{...score,match_events:[goal]},t),false);
});
test('never borrow a scorer across a score change, timeout, opposing team or ambiguity',()=>{
 for(const rows of [
  [row({...score,home_score:2,match_events:[goal]})],
  [row({...score,match_events:[goal]},SCORER_GRACE_MS+1)],
  [row({...score,match_events:[{...goal,team:'away'}]})],
  [row({...score,match_events:[goal,{...goal,id:'another'}]})],
  [row({...score,match_events:[{...goal,player:'Goal Confirmed'}]})],
  [row({...score,match_events:[{...goal,time:null}]})]
 ]){
  const result=enrichDelayedScorer(old,score,t,rows);
  assert.doesNotMatch(policy.detectMatchSocialEvent({oldMatch:old,newMatch:result.match,nowMs:t}).details.scorer,/New scorer|Goal Confirmed/);
 }
 const wrong={...score,match_events:[{...goal,team:'away'}]};
 assert.doesNotMatch(policy.detectMatchSocialEvent({oldMatch:old,newMatch:enrichDelayedScorer(old,wrong,t,[]).match,nowMs:t}).details.scorer,/New scorer/);
});
test('own goal credited to opposite side only with explicit own-goal evidence',()=>{
 const own={...goal,team:'away',text:'Own Goal'};
 assert.equal(enrichDelayedScorer(old,score,t,[row({...score,match_events:[own]})]).resolved,true);
});
