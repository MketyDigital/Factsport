import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedCrestEvidence,verifiedCrest} from '../lib/ingestion/factsport-espn-crest-repair.mjs';
const f={espn_id:'123',league:'Carabao Cup',home_team:'Liverpool',away_team:'AFC Bournemouth',match_date:'2026-12-16T19:00:00Z'};
const raw={id:'123',date:f.match_date,competitions:[{competitors:[{homeAway:'home',team:{id:'364',displayName:'Liverpool'}},{homeAway:'away',team:{id:'349',displayName:'AFC Bournemouth'}}]}]};
test('crest recovery needs exact linked event, ordered teams and verified image',async()=>{
 const evidence=linkedCrestEvidence(f,raw);
 assert.ok(evidence);assert.equal(evidence.home[0],'https://a.espncdn.com/i/teamlogos/soccer/500/364.png');
 assert.equal(linkedCrestEvidence({...f,home_team:'Everton'},raw),null);
 assert.equal(linkedCrestEvidence({...f,espn_id:'124'},raw),null);
 assert.equal(await verifiedCrest(evidence.home,new Map(),async()=>new Response('bad',{status:404})),null);
 assert.equal(await verifiedCrest(evidence.home,new Map(),async()=>new Response('bytes',{headers:{'Content-Type':'image/png'}})),evidence.home[0]);
});
