import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverTeamCrest,fillMissingMatchCrests} from '../lib/media/team-crest-recovery.mjs';
import fs from 'node:fs';
const crest='https://crests.football-data.org/65.png';
const other='https://crests.football-data.org/66.png';
const evidence={league:'Premier League',team:'Manchester City',crest,team_id:'65',origin:'standings'};
test('missing fixture crests recover from unambiguous competition-scoped team evidence',()=>{
 assert.equal(recoverTeamCrest('Man City','Premier League',[evidence]),crest);
 assert.equal(recoverTeamCrest('Man Utd','Premier League',[evidence]),null);
 assert.equal(recoverTeamCrest('Manchester City Women','Premier League',[evidence]),null);
 assert.equal(recoverTeamCrest('Man City','Champions League',[evidence]),crest);
 assert.equal(recoverTeamCrest('Man City','Premier League',[evidence,{...evidence,crest:other,team_id:'66'}]),null);
 assert.equal(recoverTeamCrest('Man City','Premier League',[{...evidence,crest:'https://example.com/logo.png'}]),null);
 const row={league:'Premier League',home_team:'Man City',away_team:'Man Utd',home_logo:null,away_logo:other,home_score:0};
 assert.deepEqual(fillMissingMatchCrests([row],[evidence]),[{...row,home_logo:crest}]);
 assert.equal(fillMissingMatchCrests([{...row,home_logo:'https://retired.supabase.co/old.png'}],[evidence])[0].home_logo,crest);
});
test('schedule retains the known crest only when the ordered team has not changed',()=>{
 const source=fs.readFileSync('workers/factsport-schedule-sync.mjs','utf8');
 for(const side of ['home','away'])assert.ok(source.includes(side+'_logo = CASE WHEN public.matches.'+side+'_team=excluded.'+side+'_team THEN COALESCE'));
});

test('domestic cup recovery may use exact same-country league identities, never unrelated competitions',()=>{
 assert.equal(recoverTeamCrest('Man City','FA Cup',[evidence]),crest);
 assert.equal(recoverTeamCrest('Man City','Carabao Cup',[evidence]),crest);
 assert.equal(recoverTeamCrest('Man City','Copa del Rey',[evidence]),null);
 assert.equal(recoverTeamCrest('Man City Women','FA Cup',[evidence]),null);
 assert.equal(recoverTeamCrest('Man City','FA Cup',[evidence,{...evidence,league:'Championship',team_id:'66',crest:other}]),null);
});

test('Liverpool crest is reused across English league and cup provider records without guessing',()=>{
 const existing={league:'Premier League',team:'Liverpool FC',crest:'https://crests.football-data.org/64.png',team_id:'64',origin:'standings'};
 const row={league:'Carabao Cup',home_team:'Liverpool',away_team:'Liverpool Women',home_logo:null,away_logo:null};
 assert.equal(fillMissingMatchCrests([row],[existing])[0].home_logo,existing.crest);
 assert.equal(fillMissingMatchCrests([row],[existing])[0].away_logo,null);
 assert.equal(recoverTeamCrest('Liverpool','Copa del Rey',[existing]),null);
});

test('repair binds crest lookup lists as scalar JSON text with server-side array expansion',()=>{
 const source=fs.readFileSync('workers/factsport-espn-crest-repair.mjs','utf8');
 assert.ok(source.includes('fetch_types:false'));
 assert.ok(!source.includes('sql.array('));
 assert.ok(source.includes('jsonb_array_elements_text'));
 assert.ok(source.includes('JSON.stringify(leagues)'));
 assert.ok(source.includes('JSON.stringify(names)'));
});

test('continental and domestic crests resolve in both directions without merging countries or team categories',()=>{
 const liverpool={league:'Champions League',team:'Liverpool FC',crest:'https://crests.football-data.org/64.png',origin:'history'};
 assert.equal(recoverTeamCrest('Liverpool','Carabao Cup',[liverpool]),liverpool.crest);
 assert.equal(recoverTeamCrest('Liverpool','Premier League',[liverpool]),liverpool.crest);
 assert.equal(recoverTeamCrest('Liverpool Women','Premier League',[liverpool]),null);
 assert.equal(recoverTeamCrest('Liverpool','World Cup',[liverpool]),null);
 assert.equal(recoverTeamCrest('Man City','Europa League',[evidence,{...evidence,league:'La Liga',crest:other,team_id:'66'}]),null);
 assert.equal(recoverTeamCrest('Germany','Euros',[{league:'World Cup',team:'Germany',crest:'https://a.espncdn.com/i/teamlogos/countries/500/ger.png',origin:'history'}]),'https://a.espncdn.com/i/teamlogos/countries/500/ger.png');
});
test('public match and standing readers share scalar-parameter crest hydration',()=>{
 const read=fs.readFileSync('lib/adapters/postgres-match-crests.ts','utf8');
 const tables=fs.readFileSync('lib/adapters/postgres-homepage.ts','utf8');
 assert.ok(!read.includes('sql.array('));
 assert.ok(read.includes('jsonb_array_elements_text'));
 assert.ok(read.includes('hydrateStandingCrests'));
 assert.ok(tables.includes('hydrateStandingCrests(sql, await sql'));
});

test('system-wide crest repair inventory is read-only and bounded by actual scheduled competition days',()=>{
 const source=fs.readFileSync('workers/factsport-espn-crest-repair.mjs','utf8');
 assert.ok(source.includes("phase='coverage_inventory'"));
 assert.ok(source.includes("inventory_read_only"));
 assert.ok(source.includes("interval '35 days'"));
 assert.ok(source.includes("day_window"));
 assert.ok(source.includes("groups.length>1200"));
});
