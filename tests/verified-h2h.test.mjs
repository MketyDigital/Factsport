import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVerifiedHeadToHead} from '../lib/media/verified-h2h.mjs';
const f={id:'current',home_team:'North',away_team:'South',match_date:'2026-12-12T15:00:00Z'};
const row=(id,home,away,hs,as,extra={})=>({id,home_team:home,away_team:away,home_score:hs,away_score:as,status:'FT',league:'Cup',match_date:'2026-12-01T15:00:00Z',final_result_provider:'espn',final_result_verified_at:'2026-12-01T18:00:00Z',...extra});
test('canonical H2H counts reversed venues and excludes unverified, future, unrelated and shootout records',()=>{
const a=row('a','North','South',2,1), b=row('b','South','North',0,1), c=row('c','South','North',1,1);
const result=buildVerifiedHeadToHead([a,b,c,a,row('d','North','Other',4,0),row('e','North','South',5,0,{status:'PEN'}),row('f','North','South',2,0,{final_result_provider:null}),row('g','North','South',2,0,{match_date:f.match_date})],f);
assert.equal(result.aggregates.numberOfMatches,3);assert.equal(result.aggregates.homeTeam.wins,2);assert.equal(result.aggregates.homeTeam.draws,1);assert.equal(result.aggregates.awayTeam.wins,0);
assert.equal(buildVerifiedHeadToHead([],f),null);
});

test('H2H resolves proven provider aliases in both orientations without merging derby or reserve teams',()=>{
 const fixture={...f,home_team:'Man City',away_team:'Newcastle'};
 const result=buildVerifiedHeadToHead([
  row('a','Manchester City','Newcastle United',2,0),
  row('b','Newcastle United','Manchester City FC',1,2),
  row('c','Man Utd','Newcastle',5,0),
  row('d','Manchester City U21','Newcastle',5,0)
 ],fixture);
 assert.equal(result.aggregates.numberOfMatches,2);
 assert.equal(result.aggregates.homeTeam.wins,2);
});
