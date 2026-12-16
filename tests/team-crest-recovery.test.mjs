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
 assert.equal(recoverTeamCrest('Man City','Champions League',[evidence]),null);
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
