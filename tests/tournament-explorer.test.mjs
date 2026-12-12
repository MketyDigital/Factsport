import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCompetitionStage,recordedEdition,recordedMatchWinner} from '../lib/media/tournament-explorer.mjs';
test('tournament stages do not mistake generic final stage for the final or playoff for last 16',()=>{
 assert.equal(normalizeCompetitionStage('Knockout Phase Play-offs'),'KNOCKOUT_PHASE_PLAY_OFFS');
 assert.equal(normalizeCompetitionStage('League Phase'),'LEAGUE_STAGE');
 assert.equal(normalizeCompetitionStage('Final Stage'),'FINAL_STAGE');
 assert.equal(normalizeCompetitionStage('Quarter-final'),'QUARTER_FINALS');
 assert.equal(recordedEdition(null),'unknown');
 assert.equal(recordedEdition('2026'),'2026');
});
test('bracket match winner requires verified complete non-shootout score',()=>{
 const match={status:'FT',home_score:2,away_score:1,final_result_provider:'football-data',final_result_verified_at:'2026-12-12T15:00:00Z'};
 assert.equal(recordedMatchWinner(match),'home');
 for(const bad of [{...match,status:'PEN'},{...match,away_score:null},{...match,final_result_provider:null},{...match,home_score:1}])assert.equal(recordedMatchWinner(bad),null);
});
