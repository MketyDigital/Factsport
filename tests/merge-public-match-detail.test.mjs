import test from 'node:test';
import assert from 'node:assert/strict';
import {mergePublicMatchDetail} from '../lib/live/merge-public-match-detail.mjs';
const goal={id:'g1',type:'goal',team:'home',player:'Player One',time:12};
const base={id:'match',status:'LIVE',home_score:1,away_score:0,match_events:[goal],events:[goal],displayClock:"12'",stats:{home:{shots:2}}};
test('score-only refresh preserves known goals and rich stats',()=>{
 const merged=mergePublicMatchDetail(base,{id:'match',status:'LIVE',home_score:1,away_score:0,source:'postgres_snapshot'});
 assert.deepEqual(merged.match_events,[goal]);assert.deepEqual(merged.events,[goal]);assert.equal(merged.displayClock,"12'");assert.equal(merged.stats.home.shots,2);
 assert.deepEqual(mergePublicMatchDetail(base,{...merged,events:[],match_events:[]}).events,[goal]);
});
test('new events and corrected scorer update by stable ID; zero is a valid score',()=>{
 const corrected={...goal,player:'Correct Player'};
 const next=mergePublicMatchDetail(base,{status:'LIVE',home_score:1,away_score:0,events:[corrected]});
 assert.deepEqual(next.events,[corrected]);
 const varUpdate=mergePublicMatchDetail(base,{status:'LIVE',home_score:0,away_score:0,events:[]});
 assert.equal(varUpdate.home_score,0);assert.deepEqual(varUpdate.events,[]);
});
test('incomplete or stale snapshots cannot erase a score or regress status',()=>{
 assert.equal(mergePublicMatchDetail(base,{status:'LIVE',home_score:null,away_score:0}).home_score,1);
 assert.equal(mergePublicMatchDetail(base,{status:'SCHEDULED',home_score:0,away_score:0}),base);
 const final={...base,status:'FT'};
 assert.equal(mergePublicMatchDetail(final,{status:'LIVE',home_score:0,away_score:0}),final);
 const recent={...base,observedAt:'2026-12-15T12:15:00Z'};
 assert.equal(mergePublicMatchDetail(recent,{status:'LIVE',home_score:0,away_score:0,source_updated_at:'2026-12-15T12:00:00Z'}),recent);
});
test('own goal credited to benefiting side, not scorer team',()=>{
 const own={...goal,team:'away',text:'Own Goal'};
 const result=mergePublicMatchDetail({...base,match_events:[own],events:[own]},{status:'LIVE',home_score:1,away_score:0});
 assert.deepEqual(result.events,[own]);
 assert.deepEqual(mergePublicMatchDetail(result,{status:'LIVE',home_score:0,away_score:0}).events,[]);
});

test('clock-only frames advance the visible minute without losing scorers, and clockless frames do not refresh its anchor',()=>{
 const initial={...base,displayClock:"12'",observedAt:'2026-12-15T12:00:00Z'};
 const next=mergePublicMatchDetail(initial,{status:'LIVE',home_score:1,away_score:0,displayClock:"13'",observedAt:'2026-12-15T12:01:00Z'});
 assert.equal(next.displayClock,"13'");assert.deepEqual(next.events,[goal]);
 const pulse=mergePublicMatchDetail(next,{status:'LIVE',home_score:1,away_score:0,observedAt:'2026-12-15T12:02:00Z'});
 assert.equal(pulse.clockObservedAt,'2026-12-15T12:01:00Z');
 assert.equal(pulse.displayClock,"13'");
});
