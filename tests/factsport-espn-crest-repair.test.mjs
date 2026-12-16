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
 assert.equal((await readCrestProvider('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.league_cup/scoreboard',async()=>{throw new TypeError('network')})).error,'network');
 assert.equal((await readCrestProvider('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.league_cup/scoreboard',async()=>new Response('bad',{status:503}))).error,'http_503');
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
  assert.deepEqual(await readCrestProvider('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.league_cup/scoreboard'),{data:{events:[]}});
  assert.equal(await verifiedCrest(['https://a.espncdn.com/i/teamlogos/soccer/500/364.png'],new Map()),'https://a.espncdn.com/i/teamlogos/soccer/500/364.png');
  assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});

test('provider fetch uses a URL string and bounded same-origin redirects',async()=>{
 const {readCrestProvider}=await import('../lib/ingestion/factsport-espn-crest-repair.mjs');
 const url=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.league_cup/scoreboard');
 let calls=0;
 const result=await readCrestProvider(url,async(input,options)=>{
  assert.equal(typeof input,'string');assert.equal(options.redirect,'manual');
  calls++;
  if(calls===1)return new Response(null,{status:302,headers:{Location:'?dates=20261216'}});
  assert.equal(new URL(input).searchParams.get('dates'),'20261216');
  return Response.json({events:[]});
 });
 assert.deepEqual(result,{data:{events:[]}});assert.equal(calls,2);
 calls=0;
 assert.equal((await readCrestProvider(url,async()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://example.com/'}});})).error,'redirect_disallowed');
 assert.equal(calls,1);
 assert.equal((await readCrestProvider(url,async()=>new Response(null,{status:302,headers:{Location:'?loop=1'}}))).error,'redirect_limit');
 assert.equal((await readCrestProvider('https://example.com/',async()=>{throw Error('must not fetch');})).error,'invalid_provider_url');
 assert.equal((await readCrestProvider(url,async()=>{throw new TypeError('DNS resolve host failed');})).error,'network_dns');
});

test('reviewed cup crest fallback is exact, competition-scoped and requires linked evidence',async()=>{
 const {reviewedCupCrest,reviewedCupCrestUrl,withReviewedCupCrests}=await import('../lib/ingestion/factsport-reviewed-cup-crests.mjs');
 const f={league:'Copa del Rey',home_team:'Reus FC Reddis',away_team:'Real Sociedad'};
 const url=reviewedCupCrest(f,'home');
 assert.ok(url);assert.equal(reviewedCupCrestUrl(url),url);
 assert.equal(reviewedCupCrest(f,'away'),null);
 assert.equal(reviewedCupCrest({...f,league:'Carabao Cup'},'home'),null);
 assert.equal(reviewedCupCrest({...f,home_team:'Reus FC Reddis B'},'home'),null);
 assert.equal(reviewedCupCrest({...f,home_team:'Reus FC Reddis Women'},'home'),null);
 assert.equal(withReviewedCupCrests(f,null),null);
 assert.deepEqual(withReviewedCupCrests(f,{home:[],away:[]}),{home:[url],away:[]});
 assert.equal(reviewedCupCrestUrl('https://example.com/logo.png'),null);
 const {verifiedCrest}=await import('../lib/ingestion/factsport-espn-crest-repair.mjs');
 assert.equal(await verifiedCrest([url],new Map(),async()=>new Response('not an image',{headers:{'content-type':'image/webp'}})),null);
 const bytes=new Uint8Array(64);bytes.set(new TextEncoder().encode('RIFFxxxxWEBP'));
 assert.equal(await verifiedCrest([url],new Map(),async()=>new Response(bytes,{headers:{'content-type':'image/webp'}})),url);
});
