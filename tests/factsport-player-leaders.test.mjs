import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeEspnPlayerLeaders} from '../lib/ingestion/factsport-player-leaders.mjs';
import {COMPETITION_STATISTICS,STATISTICS_CODES,STATISTICS_LEAGUE_CODES} from '../lib/media/competition-statistics.mjs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS} from '../lib/ingestion/factsport-espn-reconciliation.mjs';

const leader=(id,value,team=1,appearances=15)=>({value,athlete:{id:String(id),displayName:'Player '+id,team:{id:String(team),displayName:'Club '+team,abbreviation:'CL'+team,logos:[{href:'https://a.espncdn.com/i/teamlogos/soccer/500/'+team+'.png'}]},statistics:[{name:'appearances',value:appearances}]}});
const payload=(slug='eng.1',year=2026)=>({league:{slug},season:{year},stats:[
 {name:'goalsLeaders',leaders:[leader(1,13),leader(2,10)]},
 {name:'assistsLeaders',leaders:[leader(3,12),leader(1,5)]},
]});
test('all 30 public competition codes exactly match the verified ESPN mapping',()=>{
 assert.equal(STATISTICS_CODES.size,30);
 for(const [name,slug] of Object.entries(FACTSPORT_ESPN_SOCCER_COMPETITIONS)){
  assert.deepEqual(COMPETITION_STATISTICS[STATISTICS_LEAGUE_CODES[name]],[name,slug]);
 }
});
test('independent leaderboard union preserves nonmembership as unknown',()=>{
 const s=normalizeEspnPlayerLeaders(payload(),'PL');
 assert.equal(s.season,'2026');
 assert.equal(s.rows.length,3);
 const [both,goals,assists]=s.rows;
 assert.equal(both.player_id,'espn:1');
 assert.equal(both.team_id,'espn:1');
 assert.equal(both.goals,13);assert.equal(both.assists,5);
 assert.equal(goals.goals,10);assert.equal(goals.assists,null);
 assert.equal(assists.goals,null);assert.equal(assists.assists,12);
 assert.equal(both.appearances,15);assert.equal(both.minutes_played,null);
 assert.match(both.team_crest,/^https:\/\/a\.espncdn\.com\//);
});
test('reject wrong competition, duplicate player, incomplete lists, invalid values and conflicting teams',()=>{
 assert.equal(normalizeEspnPlayerLeaders(payload(),'PD'),null);
 for(const corrupt of [
  p=>p.stats.pop(),
  p=>p.stats[0].leaders.push(leader(1,2)),
  p=>p.stats[0].leaders[0].value=-1,
  p=>p.stats[1].leaders[1].athlete.team.id='99',
  p=>p.stats[1].leaders[1].athlete.statistics[0].value=17,
  p=>p.season.year='invalid',
 ]){const p=payload();corrupt(p);assert.equal(normalizeEspnPlayerLeaders(p,'PL'),null);}
});
test('tournament edition comes from provider rather than the current calendar year',()=>{
 assert.equal(normalizeEspnPlayerLeaders(payload('uefa.euro',2024),'EC').season,'2024');
});
test('stats worker writes player snapshots only, and schema allows unknown goals',()=>{
 const worker=fs.readFileSync(new URL('../workers/factsport-player-stats-sync.mjs',import.meta.url),'utf8');
 const migration=fs.readFileSync(new URL('../db/migrations/0078_factsport_independent_player_leaders.sql',import.meta.url),'utf8');
 assert.match(worker,/INSERT INTO public\.competition_player_stats/);
 assert.doesNotMatch(worker,/(?:INSERT INTO|UPDATE|DELETE FROM) public\.(?:matches|competition_standings|media_)/i);
 assert.match(worker,/pg_advisory_xact_lock/);
 assert.match(worker,/dryRun\?\{state:'validated'/);
 assert.match(migration,/ALTER COLUMN goals DROP NOT NULL/);
 assert.doesNotMatch(migration,/GRANT|DELETE|TRUNCATE|DROP TABLE/i);
});
