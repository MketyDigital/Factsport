const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {run}=require('../scripts/run-staging-daily-acceptance.cjs');
const id='11111111-1111-4111-8111-111111111111';
const token='a'.repeat(64);
const base={type:'daily_fixtures',processToken:token,dispatchToken:token};
function mock(result){const calls=[];return {calls,fetcher:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});assert.equal(opts.redirect,'error');return new Response(JSON.stringify(result),{status:200});}}}
test('read-only preview and separately confirmed preparation use only canonical matchday command',async()=>{
 const preview=mock({status:'preview',type:'daily_fixtures',deliveries:[]});
 await run({...base,mode:'preview'},preview.fetcher);
 assert.deepEqual(preview.calls[0].body,{dailyType:'daily_fixtures',mode:'preview'});
 const prepare=mock({status:'queued',deliveries:1});
 await assert.rejects(()=>run({...base,mode:'prepare'},prepare.fetcher));
 assert.equal(prepare.calls.length,0);
 await run({...base,mode:'prepare',confirmation:'PREPARE-TODAY-MEDIA'},prepare.fetcher);
 assert.deepEqual(prepare.calls[0].body,{dailyType:'daily_fixtures',mode:'prepare'});
});
test('delivery requires exact ID, type, explicit confirmation and actual receipt, no blind retry',async()=>{
 const m=mock({status:'completed',outcome:'succeeded',providerReceiptPresent:true,channelKey:'tg_public_1',eventType:'daily_fixtures',artwork:'image/gif'});
 const args={...base,mode:'deliver',deliveryId:id,confirmation:'SEND-ONE-STAGING-POST'};
 await run(args,m.fetcher);
 assert.deepEqual(m.calls[0].body,{deliveryId:id,dailyType:'daily_fixtures'});
 await assert.rejects(()=>run({...args,deliveryId:'all'},m.fetcher));
 assert.equal(m.calls.length,1);
 const failure=mock({status:'dead_letter'});
 await assert.rejects(()=>run(args,failure.fetcher));assert.equal(failure.calls.length,1);
});
test('preparation is staging-only, uses saved channel routes and requires closed database switches',()=>{
 const process=fs.readFileSync('lib/media/process-daily-social.mjs','utf8');
 assert.match(process,/prepareType&&\(control\?\.capture_enabled!==false\|\|control\?\.dispatch_enabled!==false\)/);
 assert.match(process,/SELECT event_key,channel_id::text,is_enabled FROM public.media_social_event_routes/);
 assert.ok(process.indexOf("if(preview)return")<process.indexOf("const result=await persistMatchSocialPlanInTransaction"));
 const route=fs.readFileSync('app/api/internal/social/events/process/route.ts','utf8');
 assert.match(route,/FACTSPORT_SOCIAL_RELEASE_PREPARED==='true'/);
});
