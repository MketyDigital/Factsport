import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyLegacyNews,buildReview,approvedRows} from '../scripts/legacy-news-preservation.mjs';
const row=(id,slug)=>({id,slug,title:'Original article',body:'Original body',created_at:'2026-01-29T00:00:00Z'});
test('legacy daily automation excluded and non-automated metadata requires affirmative provenance review',()=>{
 const rows=[row('a','daily-briefing-2026-02-22'),row('b','matchday-roundup-2026-03-10'),row('c','bundesliga-roundup-2026-02-22'),row('d','original-transfer-report')];
 assert.equal(classifyLegacyNews(rows[0]),'known_automated');
 assert.equal(classifyLegacyNews(rows[2]),'automation_review_excluded');
 const review=buildReview(rows);assert.equal(review.length,1);
 assert.deepEqual(approvedRows(rows,review),[]);
 review[0].decision='approved_human';review[0].evidence='Editorial owner confirmation';
 assert.equal(approvedRows(rows,review).length,1);
 assert.throws(()=>approvedRows([{...rows[3],body:'changed'}],review));
 assert.throws(()=>approvedRows(rows,[{...review[0],id:'a'}]));
});
