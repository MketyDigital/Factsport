import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {digestHighlights} from '../lib/media/daily-editorial.mjs';
const source=readFileSync(new URL('../app/api/internal/editorial-ai/generate/route.ts',import.meta.url),'utf8');
test('individual and daily preview eligibility agree on scheduled fixture statuses',()=>{
 const query=source.match(/AND m\.status IN \(([^)]+)\)\s+AND m\.match_date >= now\(\) \+ interval '2 hours'/);
 assert.ok(query,'individual preview selector exists');
 const selected=[...query[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);
 for(const status of ['SCHEDULED','TIMED','NS','PRE_MATCH','FT','LIVE','POSTPONED','CANCELLED']){
  const fact={id:'test',league:'Premier League',status,match_date:'2026-12-26T15:00:00Z'};
  assert.equal(selected.includes(status),digestHighlights([fact],'editorial-preview').length===1,status);
 }
});
