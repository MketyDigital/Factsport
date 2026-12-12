import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeMatchMetadata} from '../lib/ingestion/factsport-match-metadata.mjs';
import {readFileSync} from 'node:fs';
test('metadata enrichment preserves absent sides, richer rosters and existing venue/season',()=>{
 const home=[{name:'Player A',is_starter:true},{name:'Player B',is_starter:false}];
 const old={lineups:{home,away:[{name:'Player C'}],formations:{home:'4-4-2'}},referees:['Official A'],venue:'Existing ground',season:'2026'};
 assert.deepEqual(mergeMatchMetadata(old,{lineups:{home:[],away:[]},referees:[]}),{});
 const merged=mergeMatchMetadata(old,{lineups:{home:[{name:'Player A'}],formations:{away:'4-3-3'}},venue:'Other',season:'2027'});
 assert.deepEqual(merged.lineups.home,home);assert.deepEqual(merged.lineups.away,old.lineups.away);
 assert.equal(merged.lineups.formations.away,'4-3-3');assert.equal(merged.venue,undefined);assert.equal(merged.season,undefined);
});
test('unknown starter stays unknown, explicit season and officials are accepted',()=>{
 const result=mergeMatchMetadata({},{lineups:{home:[{name:'Player A'}]},referees:['Official A','Official A'],venue:'Ground',season:'2026'});
 assert.equal(result.lineups.home[0].is_starter,null);assert.deepEqual(result.referees,['Official A']);
 assert.equal(result.season,'2026');assert.equal(result.venue,'Ground');
});
test('metadata write is permission gated and additive migration excludes settlement',()=>{
 const worker=readFileSync('workers/factsport-espn-live-sync.mjs','utf8');
 const migration=readFileSync('db/migrations/0062_factsport_espn_match_metadata_grants.sql','utf8');
 assert.match(worker,/metadataReady && metadataChanged/);
 assert.match(worker,/has_column_privilege\(current_user/);
 assert.match(worker,/AND lineups IS NOT DISTINCT FROM/);
 assert.match(migration,/GRANT UPDATE \(lineups, referees, venue, season\)/);
 assert.doesNotMatch(migration,/GRANT UPDATE \([^)]*points_distributed/);
});
