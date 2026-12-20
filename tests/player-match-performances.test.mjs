import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizePlayerMatchPerformances} from '../lib/media/player-match-performances.mjs';
const fixture={espn_id:'123',home_team:'Arsenal',away_team:'Chelsea',match_date:'2026-12-19T15:00:00Z'};
const stat=(name,value)=>({name,value,displayValue:String(value)});
const player=(id,name,stats,extra={})=>({athlete:{id,displayName:name,privateField:'never serialize'},starter:true,jersey:'10',position:{abbreviation:'F'},stats,...extra});
const raw=()=>({header:{id:'123',competitions:[{id:'123',date:fixture.match_date,status:{type:{name:'STATUS_FULL_TIME',completed:true}},competitors:[{homeAway:'home',team:{id:'1',displayName:'Arsenal'}},{homeAway:'away',team:{id:'2',displayName:'Chelsea'}}]}]},rosters:[
 {team:{id:'1'},roster:[player('101','Home player',[stat('appearances',1),stat('totalGoals',0),stat('goalAssists',2),stat('totalShots',3),stat('saves',0),stat('unknownField',999)]),player('102','Unused bench',[stat('appearances',0),stat('totalGoals',0)],{starter:false}),player('103','Season aggregate',[stat('appearances',20),stat('totalGoals',12)]),player('104','Missing participation',[stat('totalGoals',2)])]},
 {team:{id:'2'},roster:[player('201','Away goalkeeper',[stat('appearances',1),stat('saves',0),stat('goalsConceded',2),stat('totalShots',null)],{position:{abbreviation:'G'}})]}
]});
test('only confirmed participants, exact player/team IDs and explicit valid values',()=>{
 const r=normalizePlayerMatchPerformances(raw(),fixture);
 assert.equal(r.source,'espn-completed-match');
 assert.equal(r.eventId,'123');
 assert.equal(r.home.length,1);
 assert.equal(r.away.length,1);
 assert.equal(r.home[0].playerId,'espn-101');
 assert.equal(r.home[0].teamId,'espn-1');
 assert.deepEqual(r.home[0].stats,{totalGoals:0,goalAssists:2,totalShots:3});
 assert.deepEqual(r.away[0].stats,{saves:0,goalsConceded:2});
 assert.doesNotMatch(JSON.stringify(r),/privateField|unknownField|Unused bench|Season aggregate/);
});
test('reject mismatched event, team, kickoff, uncompleted, duplicated or unknown roster identity',()=>{
 for(const mutate of [
  x=>x.header.id='124',
  x=>x.header.competitions[0].date='2026-12-20T15:00:00Z',
  x=>x.header.competitions[0].competitors[1].team.displayName='Liverpool',
  x=>x.header.competitions[0].status.type.completed=false,
  x=>x.header.competitions[0].status.type.name='STATUS_CANCELED',
  x=>x.rosters[1].team.id='99',
  x=>x.rosters[1].roster[0].athlete.id='101',
  x=>delete x.rosters[1].roster[0].athlete.id,
 ]){const x=raw();mutate(x);assert.equal(normalizePlayerMatchPerformances(x,fixture),null);}
});
test('reject duplicate stat fields and invalid values without inventing zeros',()=>{
 const x=raw();
 x.rosters[0].roster[0].stats.push(stat('totalGoals',1));
 x.rosters[1].roster[0].stats=[stat('appearances',1),stat('saves',-1),stat('goalsConceded','2')];
 assert.equal(normalizePlayerMatchPerformances(x,fixture),null);
});
test('public projection remains separate from live polling, fan ratings and season totals',()=>{
 const page=fs.readFileSync(new URL('../app/match/[id]/page.tsx',import.meta.url),'utf8');
 const adapter=fs.readFileSync(new URL('../lib/adapters/espn-editorial-supplement.ts',import.meta.url),'utf8');
 const ui=fs.readFileSync(new URL('../app/components/PlayerMatchPerformancesPanel.tsx',import.meta.url),'utf8');
 assert.match(page,/completedForPerformances && extra\?\.playerPerformances\?\.eventId===String\(dbData\.espn_id\)/);
 assert.match(page,/<MatchMobileHub matchId=\{dbData\.id\} espnId=\{dbData\.espn_id\} dbData=\{clientMatchData\} playerPerformances=\{playerPerformances\}/);
 assert.match(adapter,/editorial-espn-v4/);
 assert.match(ui,/Separate from fan ratings/);
 assert.match(ui,/player\.stats\[key\]\?\?'—'/);
 assert.doesNotMatch(ui,/fetch\(/);
});
