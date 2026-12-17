import test from 'node:test';
import assert from 'node:assert/strict';
import {selectLeagueHomeMatches} from '../lib/media/home-league-matches.mjs';
const league='Premier League',now=new Date(2026,11,16,12);
const match=(id,day,status,more={})=>({id,league,match_date:new Date(2026,11,day,14).toISOString(),status,home_score:null,away_score:null,...more});
test('quiet league day renders actual nearest fixtures and scored recent results, not an empty warning',()=>{
 const rows=[match('next',19,'SCHEDULED'),match('past',13,'FT',{home_score:2,away_score:1}),match('old',10,'FT',{home_score:0,away_score:0}),match('bad',14,'FT'),match('stale',12,'SCHEDULED'),match('cancel',17,'CANCELLED'),match('other',17,'SCHEDULED',{league:'La Liga'})];
 const chosen=selectLeagueHomeMatches(rows,league,now);
 assert.equal(chosen.mode,'both');assert.deepEqual(chosen.rows.map(m=>m.id),['next','past','old']);
 assert.equal(selectLeagueHomeMatches([],league,now).mode,'empty');
 assert.equal(selectLeagueHomeMatches([rows[0]],league,now).mode,'upcoming');
 assert.equal(selectLeagueHomeMatches([rows[1]],league,now).mode,'results');
});
test('today and live matches take precedence and duplicate IDs are removed',()=>{
 const rows=[match('next',19,'SCHEDULED'),match('today',16,'SCHEDULED'),match('live',16,'LIVE'),match('today',16,'SCHEDULED')];
 const chosen=selectLeagueHomeMatches(rows,league,now);
 assert.equal(chosen.mode,'today');assert.deepEqual(chosen.rows.map(m=>m.id),['live','today']);
});
