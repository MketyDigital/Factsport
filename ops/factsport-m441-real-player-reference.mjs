// Real public fixture evidence before any upload. Only normalized public stats retained.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {readCrestProvider} from './lib/ingestion/factsport-espn-crest-repair.mjs';
import {normalizeEspnEditorialSupplement} from './lib/media/espn-editorial-supplement.mjs';
import {normalizePlayerMatchPerformances,PLAYER_MATCH_FIELDS} from './lib/media/player-match-performances.mjs';
const out=process.argv[2];
assert.ok(out);
const samples=[
 {league:'Premier League',ids:['8f983788-0032-4e37-ba2c-96102ceafdbc','559d1205-e303-4882-9241-b844e7c5bfd8']},
 {league:'La Liga',ids:['ec21c957-bd76-4435-ad05-5499e268c208','6c0309c4-7b05-43f2-987f-91cedd82f16f']}
];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const references=[];
for(const sample of samples){
 const url=new URL('https://factsport.com/api/matches');
 url.search=new URLSearchParams({league:sample.league,type:'results',cursor:'2026-12-20T07:26:00Z'});
 let rows;
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(30000)});
  if(r.ok){const body=await r.text();assert.ok(body.length<5000000);rows=JSON.parse(body);break;}
  await r.body?.cancel();
  if(![429,502,503,504].includes(r.status)||attempt===2)throw Error('Fixture reference HTTP '+r.status);
  const retry=r.headers.get('retry-after');
  const delay=retry?(/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()):15000;
  assert.ok(!Number.isFinite(delay)||delay<=60000,'Public reference rate limit exceeds bounded retry');
  await pause(Math.max(15000,Number.isFinite(delay)?delay:15000));
 }
 assert.ok(Array.isArray(rows));
 let selected;
 for(const id of sample.ids){
  const fixture=rows.find(r=>r.id===id&&/^\d{1,24}$/.test(String(r.espn_id))&&['FT','FINISHED','AET','PEN'].includes(String(r.status).toUpperCase()));
  if(!fixture)continue;
  fixture.espn_id=String(fixture.espn_id);
  const providerUrl=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
  providerUrl.searchParams.set('event',fixture.espn_id);
  const provider=await readCrestProvider(providerUrl);
  if(!provider.data)continue;
  const supplement=normalizeEspnEditorialSupplement(provider.data,fixture);
  const normalized=normalizePlayerMatchPerformances(provider.data,fixture);
  if(!supplement||!normalized||normalized.home.length<11||normalized.away.length<11)continue;
  assert.equal(normalized.eventId,fixture.espn_id);
  selected={id:fixture.id,homeTeam:fixture.home_team,awayTeam:fixture.away_team,league:sample.league,performances:normalized};
  break;
 }
 assert.ok(selected,'No verified two-team player reference for '+sample.league);
 references.push(selected);
 console.log(JSON.stringify({league:sample.league,matchId:selected.id,eventId:selected.performances.eventId,homeRows:selected.performances.home.length,awayRows:selected.performances.away.length}));
 await pause(2500);
}
assert.equal(references.length,2);
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(out+'/receipt.json',JSON.stringify({readOnly:true,references,fields:PLAYER_MATCH_FIELDS},null,2));
