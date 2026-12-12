import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalTeamNameVariants,sameTeamIdentity} from '../lib/ingestion/factsport-team-identity.mjs';
import {linkedEspnIdentityMatches} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {mergeVerifiedMeetingRows} from '../lib/media/espn-editorial-supplement.mjs';
test('historical SQL search variants are bounded and exact identities only',()=>{
 const names=historicalTeamNameVariants('Man City');
 assert.ok(names.includes('manchester city'));assert.ok(names.includes('manchester city fc'));
 assert.ok(names.length<=300);assert.ok(names.every(n=>sameTeamIdentity(n,'Man City')));
 assert.ok(!names.includes('manchester united'));assert.deepEqual(historicalTeamNameVariants(''),[]);
});
test('existing ESPN link still requires ordered teams, league and kickoff identity',()=>{
 const f={espn_id:'1',league:'Premier League',home_team:'Man City',away_team:'Newcastle',match_date:'2026-12-12T15:00:00Z'};
 const e={espn_id:'1',league:f.league,home_team:'Manchester City',away_team:'Newcastle United',kickoff_ms:Date.parse(f.match_date)};
 assert.equal(linkedEspnIdentityMatches(f,e),true);
 for(const bad of [{...e,home_team:'Man Utd'},{...e,away_team:'Newcastle Reserves'},{...e,league:'FA Cup'},{...e,espn_id:'2'},{...e,kickoff_ms:e.kickoff_ms+4*3600000}])assert.equal(linkedEspnIdentityMatches(f,bad),false);
});
test('canonical verified result wins over duplicate provider meeting despite name aliases',()=>{
 const a={id:'canonical',home_team:'Man City',away_team:'Newcastle',match_date:'2026-12-01T15:00:00Z'};
 const b={id:'espn-1',espn_id:'1',home_team:'Manchester City',away_team:'Newcastle United',match_date:a.match_date};
 assert.deepEqual(mergeVerifiedMeetingRows([a],[b]),[a]);
});
