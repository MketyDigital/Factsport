import test from 'node:test';
import assert from 'node:assert/strict';
import {claimNextMatchDelivery,startMatchDelivery,recordMatchDeliveryResult,matchReceiptSummary} from '../lib/media/match-social-dispatch.mjs';
const workerId='11111111-1111-4111-8111-111111111111';
const id='22222222-2222-4222-8222-222222222222';
const eventId='33333333-3333-4333-8333-333333333333';
const now=Date.now();
const settings={page_id:'123456'};
const snapshot={scope:'public_media',provider:'meta',channelKey:'fb1',contentText:'Goal update',linkUrl:'https://factsport.com/match/'+id,artworkSpec:null};
const base={id,event_id:eventId,attempt_id:id,attempts:1,lease_owner:workerId,lease_expires_at:new Date(now+300000),status:'processing',outcome:'started',provider_started_at:null,
  detected_at:new Date(now-60000),provider:'meta',channel_key:'fb1',is_enabled:true,route_enabled:true,surface_scope:'public_media',supports_media:true,
  settings:JSON.stringify(settings),content_snapshot:JSON.stringify(snapshot),event_payload:'{}',event_type:'goals'};
const job={deliveryId:id,eventId,workerId,attemptNumber:1,provider:'meta',channelKey:'fb1',settings};
function db({gate=true,capture=true,row=base,expired=null,role='factsport_v2_social_dispatcher'}={}){
  const statements=[];
  const sql={begin:async fn=>fn(async(strings,...values)=>{
    const s=strings.join('?');statements.push({s,values});
    if(s.includes('current_database'))return [{database:'factsport_v2',role}];
    if(s.includes('SELECT c.capture_enabled'))return [{capture_enabled:capture,dispatch_enabled:gate,is_enabled:true,images_enabled:true}];
    if(s.includes('SELECT daily_fixtures_enabled'))return [{daily_fixtures_enabled:true,daily_results_enabled:true}];
    if(s.includes('lease_expires_at<=now()'))return expired?[expired]:[];
    if(s.includes('d.content_snapshot::text')&&s.includes('SKIP LOCKED'))return row?[row]:[];
    if(s.includes('a.id::text AS attempt_id'))return row?[row]:[];
    return [];
  })};
  return {sql,statements};
}
test('claim is gated and rejects unrelated roles',async()=>{
  const a=db({gate:false});
  assert.equal((await claimNextMatchDelivery(a.sql,{workerId})).status,'disabled');
  assert.ok(!a.statements.some(x=>x.s.includes('INSERT INTO')));
  await assert.rejects(()=>claimNextMatchDelivery(db({role:'factsport_v2_espn_writer'}).sql,{workerId}),/identity/);
});
test('lease is atomic and only ready destinations are claimed',async()=>{
  const a=db({row:{...base,attempts:0}});
  const result=await claimNextMatchDelivery(a.sql,{workerId,readyProviders:['meta']});
  assert.equal(result.status,'claimed');
  assert.equal(result.job.attemptNumber,1);
  assert.ok(a.statements.some(x=>x.s.includes('FOR UPDATE OF d SKIP LOCKED')));
  assert.ok(a.statements.some(x=>x.s.includes('INSERT INTO public.media_social_match_delivery_attempts')));
  const b=db();
  assert.equal((await claimNextMatchDelivery(b.sql,{workerId})).status,'deferred');
  assert.ok(!b.statements.some(x=>x.s.includes('INSERT INTO')));
});
test('expired pre-handoff lease retries; expired started handoff dead-letters',async()=>{
  for(const started of [false,true]){
    const a=db({expired:{...base,provider_started_at:started?new Date(now):null}});
    const r=await claimNextMatchDelivery(a.sql,{workerId,nowMs:now});
    assert.equal(r.status,started?'dead_letter':'retry');
    assert.ok(a.statements.some(x=>x.values.includes(started?'unknown_result':'retryable_failure')));
  }
});
test('handoff is single-use and rechecks destination settings',async()=>{
  const a=db();
  assert.equal(await startMatchDelivery(a.sql,job),true);
  assert.ok(a.statements.some(x=>x.s.includes('SET provider_started_at=now()')));
  await assert.rejects(()=>startMatchDelivery(db({row:{...base,provider_started_at:new Date(now)}}).sql,job),/already_started/);
  assert.equal(await startMatchDelivery(db({row:{...base,settings:'{"page_id":"999999"}'}}).sql,job),false);
});
test('only a confirmed provider receipt completes; ambiguous result never retries',async()=>{
  for(const [input,status,outcome] of [
    [{outcome:'succeeded',providerPostId:'post-1'},'completed','succeeded'],
    [{outcome:'succeeded'},'dead_letter','unknown_result'],
    [{outcome:'unknown_result'},'dead_letter','unknown_result'],
    [{outcome:'retryable_failure'},'retry','retryable_failure']
  ]){
    const a=db({row:{...base,provider_started_at:new Date(now)}});
    assert.deepEqual(await recordMatchDeliveryResult(a.sql,job,input),{status,outcome});
  }
  await assert.rejects(()=>recordMatchDeliveryResult(db().sql,job,{outcome:'succeeded',providerPostId:'post-1'}),/handoff_mismatch/);
  assert.equal((await recordMatchDeliveryResult(db().sql,job,{outcome:'retryable_failure'},{beforeHandoff:true})).status,'retry');
});

test('partial receipt is retained and sanitized without retry or raw payload',async()=>{
 const input={outcome:'unknown_result',errorCode:'telegram_partial_delivery',providerPostId:'[{"chatId":"-1001234567890","messageIds":[42]}]',responseSummary:{provider:'telegram',destinationCount:1,expectedDestinationCount:2,token:'not-for-ledger',raw:{secret:'no'}}};
 assert.deepEqual(matchReceiptSummary('telegram',input),{provider:'telegram',destinationCount:1,expectedDestinationCount:2,transportCode:'telegram_partial_delivery'});
 const a=db({row:{...base,provider_started_at:new Date(now)}});
 assert.deepEqual(await recordMatchDeliveryResult(a.sql,{...job,provider:'telegram'},input),{status:'dead_letter',outcome:'unknown_result'});
 const statement=a.statements.find(x=>x.s.includes('provider_response='));
 assert.ok(statement.values.includes(input.providerPostId));
 assert.ok(statement.values.includes(JSON.stringify(matchReceiptSummary('telegram',input))));
 assert.ok(!JSON.stringify(statement.values).includes('not-for-ledger'));
 assert.deepEqual(matchReceiptSummary('telegram',{responseSummary:{destinationCount:6,expectedDestinationCount:'2'},errorCode:'bad code'}),{provider:'telegram'});
});

test('canonical daily acceptance requires both switches closed and exactly the selected content type',async()=>{
 const daily={...base,attempts:0,event_type:'daily_fixtures',event_key:new Date(now+3600000).toISOString().slice(0,10)};
 const options={workerId,readyProviders:['meta'],canaryDeliveryId:id,canaryDailyType:'daily_fixtures'};
 const a=db({capture:false,gate:false,row:daily});
 const result=await claimNextMatchDelivery(a.sql,options);
 assert.equal(result.status,'claimed');
 assert.equal(result.job.stagingCanary,true);
 assert.ok(a.statements.some(x=>x.s.includes('d.id=?::uuid AND d.attempts=0 AND e.event_type=?')&&x.values.includes(id)&&x.values.includes('daily_fixtures')));
 assert.ok(a.statements.some(x=>x.s.includes('INSERT INTO public.media_social_match_delivery_attempts')&&x.values.includes('{"stagingCanary":true}')));
 assert.equal((await claimNextMatchDelivery(db({capture:true,gate:false,row:daily}).sql,options)).status,'disabled');
 assert.equal((await claimNextMatchDelivery(db({capture:false,gate:false,row:daily}).sql,{workerId})).status,'disabled');
 const handoff={...daily,attempts:1,staging_canary:true};
 assert.equal(await startMatchDelivery(db({capture:false,gate:false,row:handoff}).sql,{...job,stagingCanary:true}),true);
 assert.equal(await startMatchDelivery(db({capture:false,gate:true,row:handoff}).sql,{...job,stagingCanary:true}),false);
 assert.equal((await recordMatchDeliveryResult(db({capture:false,gate:false,row:handoff}).sql,{...job,stagingCanary:true},{outcome:'retryable_failure'},{beforeHandoff:true})).status,'dead_letter');
 const yesterday=new Date(now+3600000-86400000).toISOString().slice(0,10);
 assert.equal((await claimNextMatchDelivery(db({capture:false,gate:false,row:{...daily,event_key:yesterday}}).sql,options)).status,'skipped');
});
