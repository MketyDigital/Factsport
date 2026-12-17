const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {prepare}=require('../scripts/prepare-staging-social-canary.cjs');
const {run}=require('../scripts/run-staging-social-canary.cjs');
const token='test-token-'.repeat(8),publicationId='11111111-1111-4111-8111-111111111111';
const base={FACTSPORT_SOCIAL_DISPATCH_TOKEN:token,FACTSPORT_META_PAGE_1_ACCESS_TOKEN:token,FACTSPORT_TELEGRAM_BOT_TOKEN:'123456789:abcdefghijklmnopqrstuvwx'};
test('default mode off and explicit canary flags allow only independently reviewed providers',()=>{
 const off=prepare(base,'off');
 assert.equal(off.FACTSPORT_SOCIAL_DISPATCH_READY,'false');
 assert.equal(off.FACTSPORT_SOCIAL_CANARY_ONLY,'false');
 const on=prepare(base,'facebook-telegram','a'.repeat(32));
 for(const key of ['FACTSPORT_SOCIAL_CANARY_ONLY','FACTSPORT_SOCIAL_DISPATCH_READY','FACTSPORT_SOCIAL_PROVIDER_META_READY','FACTSPORT_SOCIAL_PROVIDER_TELEGRAM_READY','FACTSPORT_SOCIAL_MEDIA_META_READY','FACTSPORT_SOCIAL_MEDIA_TELEGRAM_READY'])assert.equal(on[key],'true');
 for(const key of ['FACTSPORT_SOCIAL_PROVIDER_BUFFER_READY','FACTSPORT_SOCIAL_PROVIDER_MAKE_READY','FACTSPORT_MEDIA_AUTOMATION_READY','FACTSPORT_MATCH_SOCIAL_DISPATCH_READY','FACTSPORT_MATCH_SOCIAL_TELEGRAM_MOTION_READY','FACTSPORT_EDITORIAL_SCHEDULER_READY'])assert.equal(on[key],'false');
 assert.equal(on.FACTSPORT_SOCIAL_DISPATCH_TOKEN,token);
 assert.throws(()=>prepare(base,'facebook-telegram','invalid'));
 assert.throws(()=>prepare({},'facebook-telegram','a'.repeat(32)));
});
function mock({probe=true,selected=publicationId,provider='telegram',channelKey='tg_public_1',outcome='succeeded',networkFailure=false}={}){
 const calls=[];
 return {calls,fetcher:async(url,init)=>{
  const step=url.split('/').at(-1),body=JSON.parse(init.body);
  calls.push({step,body});
  assert.equal(init.redirect,'error');
  const identity={publicationId:selected,outboxId:'22222222-2222-4222-8222-222222222222',workerId:'33333333-3333-4333-8333-333333333333',attemptNumber:1};
  let result;
  if(step==='claim'&&body.probe)result={status:'probe',identityOk:true,runtimeEnabled:true,canaryOnly:probe};
  else if(step==='claim')result={claimed:1,jobs:[{...identity,provider,channelKey,media:[]}]};
  else if(step==='deliver'){if(networkFailure)throw Error('transport');result={outcome,...(outcome==='succeeded'?{providerPostId:'actual-provider-receipt'}:{errorCode:'unconfirmed'})};}
  else if(step==='result')result={success:true,status:outcome==='succeeded'?'completed':'dead_letter'};
  else throw Error('unexpected step');
  return new Response(JSON.stringify(result),{status:200});
 }};
}
const input={publicationId,token,confirmation:'SEND-ONE-STAGING-POST'};
test('canary requires explicit confirmation and exact publication, and uses one existing claim/deliver/result sequence',async()=>{
 const m=mock();
 assert.deepEqual(await run(input,m.fetcher),{slot:'tg_public_1',outcome:'succeeded',status:'completed',providerReceiptPresent:true,imageCount:0});
 assert.deepEqual(m.calls.map(c=>c.step),['claim','claim','deliver','result']);
 assert.deepEqual(m.calls[1].body,{publicationId});
 assert.equal(m.calls[3].body.providerPostId,'actual-provider-receipt');
 const denied=mock();await assert.rejects(()=>run({...input,confirmation:''},denied.fetcher));assert.equal(denied.calls.length,0);
 for(const options of [{probe:false},{selected:'44444444-4444-4444-8444-444444444444'},{provider:'buffer',channelKey:'buf_x1'}]){
  const blocked=mock(options);await assert.rejects(()=>run(input,blocked.fetcher));assert.ok(blocked.calls.every(c=>c.step==='claim'));
 }
 const unknown=mock({outcome:'unknown_result'});assert.equal((await run(input,unknown.fetcher)).status,'dead_letter');
 const network=mock({networkFailure:true});await assert.rejects(()=>run(input,network.fetcher));assert.deepEqual(network.calls.map(c=>c.step),['claim','claim','deliver']);
});
test('server scopes SQL and prevents broad claims or automatic news routing while canary is armed',()=>{
 const claim=fs.readFileSync('app/api/internal/social/claim/route.ts','utf8');
 assert.match(claim,/canaryOnly&&!target/);
 assert.equal(claim.split('p.id=${target}::uuid').length,3);
 assert.match(claim,/p.auto_article_kind IS NULL/);
 assert.match(claim,/AND o.attempts=0/);
 assert.match(claim,/publication_id=\$\{target\}::uuid/);
 const deliver=fs.readFileSync('app/api/internal/social/deliver/route.ts','utf8');
 assert.match(deliver,/!releasePrepared&&row.auto_article_kind!==null\)\|\|input.attemptNumber!==1/);
 assert.match(fs.readFileSync('lib/media/queue-published-article-shares.ts','utf8'),/FACTSPORT_SOCIAL_CANARY_ONLY===\s*'true'/);
 const stage=fs.readFileSync('.github/workflows/v2-app-staging.yml','utf8');
 assert.match(stage,/prepare-staging-social-canary.cjs/);
 assert.match(stage,/verify-staging-social-canary.sh/);
 assert.match(fs.readFileSync('scripts/verify-staging-social-canary.sh','utf8'),/Unscoped article claim not rejected/);
 const smoke=fs.readFileSync('.github/workflows/v2-media-operational-smoke.yml','utf8');
 assert.match(smoke,/inputs.generate_one_draft == false && inputs.acknowledge_roundup_at == '' && inputs.social_canary_publication_id != ''/);
});
