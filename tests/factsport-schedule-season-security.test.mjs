import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('schedule season fill is separately permission gated and preserves score and identity',()=>{
 const w=fs.readFileSync('workers/factsport-schedule-sync.mjs','utf8');
 assert.match(w,/seasonReady&&match.season/);
 assert.match(w,/UPDATE public.matches SET season=\$\{match.season\}/);
 assert.match(w,/AND nullif\(btrim\(season\),''\) IS NULL/);
 assert.match(w,/redirect:'manual'/);
 assert.match(w,/body.resultSet.count!==body.matches.length/);
 const m=fs.readFileSync('db/migrations/0063_factsport_schedule_season_grant.sql','utf8');
 assert.match(m,/GRANT UPDATE \(season\) ON public.matches TO factsport_v2_schedule_writer/);
 const wf=fs.readFileSync('.github/workflows/v2-schedule-writer-deploy-staging.yml','utf8');
 assert.match(wf,/factsport-v2-schedule-sync/);
 assert.match(wf,/eb634fef8bb443839fd0847c6c370f85/);
 assert.match(wf,/result.schedules\|type=="array" and length==0/);
 assert.doesNotMatch(wf,/secret put|provision|rotate one-time/i);
});
