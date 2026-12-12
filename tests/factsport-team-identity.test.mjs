import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalTeamName,sameTeamIdentity,teamReviewEvidence} from '../lib/ingestion/factsport-team-identity.mjs';
import {normalizeEspnScoreboardEvent,findUniqueEspnFixtureCandidate} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {planEspnCupFixtureImports} from '../lib/ingestion/factsport-espn-cup-fixtures.mjs';
const pairs=[['Man City','Manchester City'],['Dortmund','Borussia Dortmund'],['Stuttgart','VfB Stuttgart'],['Newcastle','Newcastle United'],['Barça','Barcelona'],["M'gladbach",'Borussia Mönchengladbach'],['SC Paderborn','SC Paderborn 07'],['Elversberg','SV Elversberg'],['Union Berlin','1. FC Union Berlin'],['FC Cologne','1. FC Köln'],['Côte d’Ivoire','Ivory Coast'],['Korea Republic','South Korea'],['PSG','Paris Saint-Germain'],['Arsenal FC','Arsenal'],['Sl. Bratislava','Slovan Bratislava'],['Bayern München','Bayern Munich'],['Como','Como 1907']];
test('legacy aliases and actual reconciliation receipts resolve to the same identity',()=>{
 for(const [a,b] of pairs)assert.equal(sameTeamIdentity(a,b),true,a+' / '+b);
});
test('derbies, separate national teams, reserve and women teams cannot share identity',()=>{
 for(const [a,b] of [['Man City','Man Utd'],['Real Madrid','Atletico Madrid'],['AC Milan','Inter Milan'],['Paris FC','PSG'],['Paris','Paris FC'],['Sheffield United','Sheffield Wednesday'],['North','North Reserves'],['Barcelona','Barcelona Women'],['USA','USWNT'],['South Korea','North Korea'],['Congo','DR Congo']])assert.equal(sameTeamIdentity(a,b),false,a+' / '+b);
 assert.equal(teamReviewEvidence('Manchester City','Manchester United').strong,false);
 assert.equal(teamReviewEvidence('Madrid','Real Madrid').strong,false);
 assert.equal(canonicalTeamName(null),null);
});
const date='2026-12-12T15:00:00Z';
const raw={id:'123',date,status:{type:{state:'pre'}},competitions:[{competitors:[{homeAway:'home',team:{displayName:'Manchester City'}},{homeAway:'away',team:{displayName:'Chelsea'}}]}]};
const event=normalizeEspnScoreboardEvent(raw,'Premier League');
const fixture={id:'a',league:'Premier League',source:'football-data',espn_id:null,status:'SCHEDULED',points_distributed:false,home_team:'Man City',away_team:'Chelsea FC',match_date:date};
test('exact alias links stay unique, same competition and oriented; 48h drift is review only',()=>{
 assert.equal(findUniqueEspnFixtureCandidate(event,[fixture]).outcome,'unique_candidate');
 assert.equal(findUniqueEspnFixtureCandidate(event,[fixture,{...fixture,id:'b'}]).outcome,'ambiguous');
 assert.equal(findUniqueEspnFixtureCandidate(event,[{...fixture,league:'La Liga'}]).outcome,'no_match');
 assert.equal(findUniqueEspnFixtureCandidate(event,[{...fixture,home_team:'Chelsea',away_team:'Man City'}]).outcome,'no_match');
 const drift={...fixture,match_date:'2026-12-13T15:00:00Z'};
 const result=findUniqueEspnFixtureCandidate(event,[drift]);
 assert.equal(result.outcome,'no_match');
 assert.equal(result.reviewCandidates.length,1);
 assert.equal(findUniqueEspnFixtureCandidate(event,[fixture,{...drift,id:'b'}]).outcome,'ambiguous');
 assert.equal(planEspnCupFixtureImports([drift],[raw],'Premier League',Date.parse(date)-1000,Date.parse(date)+1000).imports.length,0);
});
