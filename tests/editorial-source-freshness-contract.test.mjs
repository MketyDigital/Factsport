import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sameEditorialSourceFacts} from '../lib/media/ai-editorial-jobs.mjs';
import {roundupOutputContract} from '../lib/media/roundup-recovery.mjs';
const original={id:'fixture',league:'Premier League',version:3,source_updated_at:'2026-12-29T20:00:00.000Z',final_result_verified_at:'2026-12-29T19:45:00.000Z',status:'FT',home_score:2,away_score:1,match_date:'2026-12-29T18:00:00.000Z',stats:{shots:7},match_events:[{type:'Goal',player:'A'}],context:{home_standing:{points:30}}};
const refreshed={...original,version:4,source_updated_at:'2026-12-29T20:01:00.000Z'};
test('unchanged complete editorial projection tolerates only forward ingestion bookkeeping',()=>{
  assert.equal(sameEditorialSourceFacts([original],[original],[]),true);
  assert.equal(sameEditorialSourceFacts([original],[refreshed],[]),true);
  assert.equal(sameEditorialSourceFacts([original],[refreshed],[{sourceId:'fixture',path:'home_score',value:2}]),true);
  assert.equal(sameEditorialSourceFacts([original],[refreshed],[{sourceId:'fixture',path:'source_updated_at',value:original.source_updated_at}]),false);
  for(const patch of [
    {version:2},{source_updated_at:null},{source_updated_at:'2026-12-29T19:00:00.000Z'},
    {id:'other'},{home_score:3},{away_score:0},{status:'LIVE'},{league:'Championship'},
    {match_date:'2026-12-30T18:00:00.000Z'},{final_result_verified_at:'2026-12-29T19:46:00.000Z'},
    {stats:{shots:8}},{match_events:[{type:'Goal',player:'B'}]},{context:{home_standing:{points:31}}}
  ])assert.equal(sameEditorialSourceFacts([original],[{...refreshed,...patch}],[]),false,JSON.stringify(patch));
  assert.equal(sameEditorialSourceFacts([original],[],[]),false);
  assert.equal(sameEditorialSourceFacts([original],[refreshed],null),false);
});
test('roundup prompt requires exactly the supplied count, including one result',()=>{
  const route=readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
  const base=route.match(/const outputContract = `([^\x60]+)`;/)?.[1];
  assert.ok(base);
  for(const count of [1,2,4]){
    const contract=roundupOutputContract(base,count);
    assert.match(contract,new RegExp('Write exactly '+count+' substantive result paragraph'));
    assert.doesNotMatch(contract,/Write 2–5 substantive paragraphs/);
    assert.match(contract,/4 to 12 integer IDs/);
    assert.match(contract,/four requiredRefs/);
  }
  assert.throws(()=>roundupOutputContract(base,0),/count_invalid/);
  assert.throws(()=>roundupOutputContract('invalid',1),/contract_invalid/);
});
test('route keeps exact snapshot audit hash, headline evidence, coverage and safe read-only retry',()=>{
 const route=readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
 assert.ok(route.includes('fingerprintAiFacts({facts:candidate.facts,coverageBody})'));
 assert.ok(route.includes('...validated.headlineClaims,...validated.claimSourceRefs.flatMap'));
 assert.ok(route.includes('currentCoverage !== coverageBody || !sameEditorialSourceFacts'));
 assert.ok(route.includes('latest?.subjectKey===candidate.subjectKey&&sameEditorialSourceFacts'));
 assert.ok(route.includes("attempt>=1 || !(error instanceof Error) || error.message!=='editorial_match_context_changed'"));
 assert.ok(route.includes('await findFactsOnce(task,recheckSubject,digest,recoverRoundup)'));
 assert.equal((route.match(/selected\.provider\.generateDraft\(/g)||[]).length,1);
 assert.ok(route.includes("throw new Error('source_facts_changed_during_generation')"));
});
