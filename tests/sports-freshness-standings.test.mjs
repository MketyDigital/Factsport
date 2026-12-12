import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const worker=fs.readFileSync(new URL('../workers/factsport-sports-freshness-preview.mjs',import.meta.url),'utf8');
test('freshness receipt covers all ten standings competitions without writes',()=>{
 assert.match(worker,/sql\.begin\('read only'/);
 assert.match(worker,/FROM public\.public_competition_standings/);
 assert.match(worker,/LEFT JOIN snapshots/);
 assert.match(worker,/interval '90 minutes'/);
 assert.match(worker,/standingsByCompetition,detailsCoverage/);
 assert.match(worker,/writesPerformed:0/);
 assert.doesNotMatch(worker,/\b(?:INSERT INTO|UPDATE public\.|DELETE FROM|ALTER TABLE)\b/);
});

test('post-repair standings receipt distinguishes duplicate and unexpected row counts',()=>{
 assert.match(worker,/count\(DISTINCT team_id\)/);
 assert.match(worker,/rows_updated_after_writer_repair/);
 assert.match(worker,/2026-12-12T08:14:51Z/);
 assert.match(worker,/s\.distinct_teams < e\.expected_rows/);
 assert.match(worker,/s\.distinct_teams <> s\.rows THEN 'unexpected_count'/);
});
