import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const worker=fs.readFileSync(new URL('../workers/factsport-competition-sync.mjs',import.meta.url),'utf8');
test('provider pacing is request scoped and provider exceptions allow fallback',()=>{
 assert.match(worker,/function createProviderReader\([^\n]*\) \{\s+let lastProviderRequestAt = 0/);
 assert.match(worker,/const timedOut = \['AbortError','TimeoutError'\]/);
 assert.match(worker,/redirect: 'manual'/);
 assert.doesNotMatch(worker,/redirect: 'error'/);
 assert.match(worker,/loadCompetition\(env, code, providerJson\)/);
 assert.match(worker,/if \(sql\) \{ try \{ await sql.end/);
});
test('deploy only updates existing staging competition worker without provisioning or secret rotation',()=>{
 const wf=fs.readFileSync(new URL('../.github/workflows/v2-competition-writer-deploy-staging.yml',import.meta.url),'utf8');
 assert.match(wf,/factsport-v2-competition-postgres/);
 assert.match(wf,/factsport_v2_competition_app/);
 assert.doesNotMatch(wf,/secret put|--method post|--method delete/);
 assert.match(wf,/result.schedules/);
});
