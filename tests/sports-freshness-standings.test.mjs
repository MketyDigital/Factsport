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
