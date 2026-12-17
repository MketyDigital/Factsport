import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {summarizeRecordedCompetition} from '../lib/media/tournament-explorer.mjs';
const final=(id,home_score,away_score,other={})=>({id,season:'2026',status:'FT',home_score,away_score,final_result_provider:'espn',final_result_verified_at:'2026-12-10T21:00:00Z',...other});
test('edition overview reports only verified, unique and matching-edition results',()=>{
 const a=final('a',2,0),b=final('b',0,0);
 const result=summarizeRecordedCompetition([a,a,b,final('c',4,3,{status:'PEN'}),final('d',3,0,{status:'AWARDED'}),final('e',5,0,{final_result_verified_at:null}),final('f',2,1,{season:'2025'}),{id:'g',season:'2026',status:'LIVE'},{id:'h',season:'2026',status:'PRE_MATCH',match_date:'2026-12-20T12:00:00Z'},{id:'i',season:'2026',status:'PRE_MATCH',match_date:'2026-12-01T12:00:00Z'}],'2026',Date.parse('2026-12-17T00:00:00Z'));
 assert.deepEqual(result,{recorded:8,completed:5,live:1,upcoming:1,verifiedResults:2,goals:2,goalsPerMatch:1,draws:1,cleanSheets:3});
});
test('an empty or unverified edition does not invent scoring metrics',()=>{
 const result=summarizeRecordedCompetition([final('a',0,0,{final_result_provider:null})],'2026');
 assert.equal(result.goals,null);assert.equal(result.draws,null);assert.equal(result.cleanSheets,null);
 assert.equal(summarizeRecordedCompetition([final('b',1,0)],'2025').recorded,0);
});
test('tournament rankings use the selected edition throughout API, reader and component',()=>{
 const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const page=read('app/tournaments/[league]/page.tsx');
 const component=read('app/components/LeagueLeaders.tsx');
 const adapter=read('lib/adapters/postgres-homepage.ts');
 for(const path of ['app/api/standings/leaders/route.ts','app/api/cache/leaders/route.ts']){
  const route=read(path);assert.match(route,/params.get\('edition'\)/);assert.match(route,/5, edition\)/);
 }
 assert.match(page,/summarizeRecordedCompetition\(matches, selectedEdition\)/);
 assert.match(page,/LeagueLeaders[^\n]+edition=\{selectedEdition\}/);
 assert.match(component,/row.season === edition/);
 assert.match(component,/encodeURIComponent\(edition\)/);
 assert.match(adapter,/season = \$\{edition \?\? null\}::text/);
});
