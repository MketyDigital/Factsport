import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEspnEditorialSupplement,mergeVerifiedMeetingRows} from '../lib/media/espn-editorial-supplement.mjs';
import {buildVerifiedHeadToHead} from '../lib/media/verified-h2h.mjs';
const fixture={id:'current',espn_id:'99',home_team:'North',away_team:'South',match_date:'2026-12-12T15:00:00Z'};
const final={type:{name:'STATUS_FULL_TIME',completed:true}};
const game=(id,extra={})=>({id,date:'2025-12-01T15:00:00Z',homeTeam:{id:'2',score:'0'},awayTeam:{id:'1',score:'2'},status:final,...extra});
const sample=()=>({header:{id:'99',competitions:[{id:'99',date:fixture.match_date,competitors:[{homeAway:'home',team:{id:'1',displayName:'North'}},{homeAway:'away',team:{id:'2',displayName:'South'}}]}]},headToHead:{games:[game('10'),game('11',{status:undefined}),game('12',{status:{type:{name:'STATUS_FINAL_PEN',completed:true}}}),game('13',{date:fixture.match_date}),game('14',{homeTeam:{id:'3',score:9}})]},gameInfo:{officials:[{displayName:'Referee A'}]},rosters:[{team:{id:'1'},athletes:[{athlete:{displayName:'Player A'},starter:true},{athlete:{displayName:'Player B'}}]},{team:{id:'3'},athletes:[{athlete:{displayName:'Wrong player'}}]}]});
test('linked summary rejects wrong match, teams and dates and preserves missing player starter flag',()=>{
 const result=normalizeEspnEditorialSupplement(sample(),fixture);
 assert.equal(result.historicalRows.length,1);
 assert.equal(result.lineups.home[1].is_starter,null);
 assert.equal(result.lineups.away.length,0);
 assert.deepEqual(result.referees,['Referee A']);
 assert.equal(normalizeEspnEditorialSupplement(sample(),{...fixture,espn_id:'100'}),null);
 assert.equal(normalizeEspnEditorialSupplement(sample(),{...fixture,home_team:'North Reserves'}),null);
 assert.equal(normalizeEspnEditorialSupplement(sample(),{...fixture,match_date:'2026-12-13T15:00:00Z'}),null);
});
test('canonical rows take precedence and historical reversed venues count correctly',()=>{
 const row=normalizeEspnEditorialSupplement(sample(),fixture).historicalRows[0];
 const canon={...row,id:'canonical',home_score:1,away_score:1};
 assert.deepEqual(mergeVerifiedMeetingRows([canon],[row]),[canon]);
 const result=buildVerifiedHeadToHead(mergeVerifiedMeetingRows([],[row]),fixture);
 assert.equal(result.aggregates.homeTeam.wins,1);
 assert.equal(result.source,'factsport-and-espn-verified-results');
 assert.equal(buildVerifiedHeadToHead([{...row,provider_evidence:undefined}],fixture),null);
});

test('statusless listed meeting requires separate completed event confirmation',async()=>{
 const {discoverEspnMeetingCandidates,verifyEspnHistoricalMeeting}=await import('../lib/media/espn-editorial-supplement.mjs');
 const candidates=discoverEspnMeetingCandidates(sample(),fixture);
 const c=candidates.find(x=>x.id==='11');
 assert.ok(c);
 const summary={header:{id:'11',competitions:[{id:'11',date:'2025-12-01T15:00:00Z',status:final,competitors:[{homeAway:'home',score:'0',team:{id:'2',displayName:'South'}},{homeAway:'away',score:'2',team:{id:'1',displayName:'North'}}]}]}};
 const verified=verifyEspnHistoricalMeeting(summary,c);
 assert.ok(verified);
 assert.equal(buildVerifiedHeadToHead([verified],fixture).aggregates.homeTeam.wins,1);
 assert.equal(verifyEspnHistoricalMeeting(summary,{...c,id:'12'}),null);
 assert.equal(verifyEspnHistoricalMeeting(summary,{...c,homeId:'3'}),null);
 summary.header.competitions[0].status={type:{name:'STATUS_IN_PROGRESS',completed:false}};
 assert.equal(verifyEspnHistoricalMeeting(summary,c),null);
});
