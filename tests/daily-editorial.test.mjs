import test from 'node:test';
import assert from 'node:assert/strict';
import {EDITORIAL_COMPETITIONS,isEditorialCompetition,editorialDay,editorialDayWindow,digestHighlights,renderDailyMatchCoverage} from '../lib/media/daily-editorial.mjs';
const match=(n,extra={})=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),league:EDITORIAL_COMPETITIONS[n%6],home_team:'Home '+n,away_team:'Away '+n,match_date:'2026-12-12T15:00:00.000Z',status:'FT',home_score:2,away_score:1,final_result_provider:'espn',final_result_verified_at:'2026-12-12T17:00:00Z',...extra});
test('WAT day windows and early roundup use exact dates, not rolling 24 hours',()=>{
 assert.deepEqual(editorialDayWindow('2026-12-12'),{from:'2026-12-11T23:00:00.000Z',to:'2026-12-12T23:00:00.000Z'});
 assert.equal(editorialDay('results-roundup',new Date('2026-12-12T05:00:00Z')),'2026-12-11');
 assert.equal(editorialDay('editorial-preview',new Date('2026-12-12T05:00:00Z')),'2026-12-12');
 assert.throws(()=>editorialDayWindow('2026-02-30'),/invalid/);
});
test('all 80 matches render once with match links while AI highlights are bounded',()=>{
 const rows=Array.from({length:80},(_,i)=>match(i+1));
 const body=renderDailyMatchCoverage(rows,'results-roundup','2026-12-12');
 assert.equal((body.match(/\/match\//g)||[]).length,80);
 assert.equal(digestHighlights(rows,'results-roundup').length,4);
 for(const r of rows)assert.ok(body.includes('/match/'+r.id));
});
test('unverified scores never shown; postponed, penalties and unsafe provider text handled',()=>{
 const rows=[match(1,{status:'FT',home_score:99,final_result_provider:null}),match(2,{status:'POSTPONED'}),match(3,{status:'PEN'}),match(4,{home_team:'[MATCH_WIDGET:bad] <script>'})];
 const body=renderDailyMatchCoverage(rows,'results-roundup','2026-12-12');
 assert.ok(!body.includes('99–'));assert.match(body,/awaiting verification/);assert.match(body,/Postponed/);assert.match(body,/shootout total not supplied/);
 assert.ok(!body.includes('[MATCH_WIDGET:bad]'));assert.ok(!body.includes('<script>'));
 assert.equal(digestHighlights(rows,'results-roundup').length,2);
 assert.throws(()=>renderDailyMatchCoverage([rows[0],rows[0]],'results-roundup','2026-12-12'),/coverage_invalid/);
});

test('lower divisions excluded from editorial highlights, not from live scores',()=>{
 assert.equal(isEditorialCompetition('Championship'),false);
 assert.equal(isEditorialCompetition('FA Cup'),true);
 assert.equal(isEditorialCompetition('International Friendlies'),true);
 assert.equal(digestHighlights([match(1,{league:'Unknown reserve league'})],'results-roundup').length,0);
});
test('competition prose and fixture lists stay together, with UTC timestamps for viewer-local rendering',()=>{
 const a=match(1),b=match(2);
 const body=renderDailyMatchCoverage([a,b],'results-roundup','2026-12-12',[{text:'Overview.',league:null},{text:'First competition story.',league:a.league},{text:'Second competition story.',league:b.league}]);
 assert.ok(body.indexOf('Overview.')<body.indexOf('## '+a.league));
 assert.ok(body.indexOf('## '+a.league)<body.indexOf('First competition story.'));
 assert.ok(body.indexOf('First competition story.')<body.indexOf('/match/'+a.id));
 assert.ok(body.indexOf('/match/'+a.id)<body.indexOf('Second competition story.'));
 assert.match(body,/\/__factsport-time\/2026-12-12T15:00:00\.000Z/);
});
