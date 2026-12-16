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

test('exact summary fallback handles missing scoreboard data and fails closed on changed identity',async()=>{
 const {summaryCrestEvidence,readCrestProvider}=await import('../lib/ingestion/factsport-espn-crest-repair.mjs');
 const summary={header:{id:'123',competitions:[{...raw.competitions[0],id:'123',date:f.match_date}]}};
 assert.ok(summaryCrestEvidence(f,summary));
 assert.equal(summaryCrestEvidence({...f,away_team:'Everton'},summary),null);
 assert.equal(summaryCrestEvidence({...f,espn_id:'456'},summary),null);
 assert.equal((await readCrestProvider('https://site.api.espn.com',async()=>{throw new TypeError('network')})).error,'network');
 assert.equal((await readCrestProvider('https://site.api.espn.com',async()=>new Response('bad',{status:503}))).error,'http_503');
});

test('provider and image helpers retain the Workers global fetch receiver',async()=>{
 const {readCrestProvider}=await import('../lib/ingestion/factsport-espn-crest-repair.mjs');
 const original=globalThis.fetch;
 let calls=0;
 try{
  globalThis.fetch=function(url){
   assert.equal(this,globalThis,'Worker fetch requires its global receiver');
   calls++;
   return Promise.resolve(String(url).includes('espncdn.com')?new Response('bytes',{headers:{'Content-Type':'image/png'}}):Response.json({events:[]}));
  };
  assert.deepEqual(await readCrestProvider('https://site.api.espn.com'),{data:{events:[]}});
  assert.equal(await verifiedCrest(['https://a.espncdn.com/i/teamlogos/soccer/500/364.png'],new Map()),'https://a.espncdn.com/i/teamlogos/soccer/500/364.png');
  assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});
