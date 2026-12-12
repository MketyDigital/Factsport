import test from 'node:test';
import assert from 'node:assert/strict';
import {competitionProgression} from '../lib/media/competition-progression.mjs';
const f={id:'a',league:'Champions League',season:'2026',stage:'QUARTER_FINALS',home_team:'North',away_team:'South',match_date:'2027-04-07T20:00:00Z',status:'FINISHED',home_score:2,away_score:1,final_result_provider:'football-data',final_result_verified_at:'2027-04-07T22:00:00Z'};
const second={...f,id:'b',home_team:'South',away_team:'North',home_score:1,away_score:1,match_date:'2027-04-14T20:00:00Z',final_result_verified_at:'2027-04-14T22:00:00Z'};
test('rules are season specific and league phase bands do not certify a team',()=>{
 assert.equal(competitionProgression(f,'2025'),null);
 assert.equal(competitionProgression(f,null),null);
 const rule=competitionProgression({...f,stage:'LEAGUE_PHASE'},'2026');
 assert.equal(rule.matches_per_club,8);
 assert.equal(rule.table_complete,false);
 assert.equal(rule.confirmed_winner,undefined);
 assert.equal(competitionProgression({...f,league:'Europa Conference League',stage:'LEAGUE_PHASE'},'2026').matches_per_club,6);
});
test('only exact two verified opposite venue legs establish aggregate outcome',()=>{
 assert.equal(competitionProgression(f,'2026',[ ],[f,second]).confirmed_winner,undefined);
 const result=competitionProgression(second,'2026',[],[f,second]);
 assert.equal(result.aggregate_home,2);
 assert.equal(result.aggregate_away,3);
 assert.equal(result.confirmed_winner,'North');
 assert.equal(result.outcome,'advances to semi-finals');
 assert.equal(competitionProgression({...second,home_score:2},'2026',[],[f,{...second,home_score:2}]).confirmed_winner,undefined);
 assert.equal(competitionProgression(second,'2026',[],[f,second,{...second,id:'c'}]).confirmed_winner,undefined);
 assert.equal(competitionProgression(second,'2026',[],[f,{...second,final_result_provider:'espn'}]).confirmed_winner,undefined);
});
test('single match final does not claim champion for shootout or unverified result',()=>{
 const final={...f,stage:'FINAL'};
 assert.equal(competitionProgression(final,'2026').confirmed_winner,'North');
 assert.equal(competitionProgression({...final,status:'PEN'},'2026').confirmed_winner,undefined);
 assert.equal(competitionProgression({...final,final_result_provider:'espn'},'2026').confirmed_winner,undefined);
 assert.equal(competitionProgression({...final,home_score:1},'2026').confirmed_winner,undefined);
});
