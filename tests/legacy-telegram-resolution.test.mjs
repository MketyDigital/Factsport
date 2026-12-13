import test from 'node:test';
import assert from 'node:assert/strict';
import resolver from '../scripts/resolve-legacy-telegram.cjs';
import handoff from '../scripts/prepare-legacy-social-handoff.cjs';
const {resolveLegacyTelegram}=resolver;
const token='123456789:'+'t'.repeat(32);
const publicOne={chatId:'@examplepublic',wants_preview:true,wants_summary:false};
const publicTwo={chatId:'-1009876543210',wants_preview:false,wants_summary:true};
const credentials={buffer_x_id:'bufferX1',buffer_x2_id:'bufferX2',buffer_fb1_id:'bufferFB1',buffer_token:'b'.repeat(64),fb1_id:'123456789012',fb1_token:'f'.repeat(64),telegram_bot_token:token,tg_general_channels:[publicOne,publicTwo],tg_vip_channels:[{chatId:'@exampleprivate'}]};
const rows=(patch={})=>[{social_config:{credentials:{...credentials,...patch}}}];
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
const first={id:-1001234567890,type:'channel',username:'examplepublic'};
const second={id:-1009876543210,type:'supergroup',username:'exampleother'};
function fetchStub(results=[first,second]){
 const calls=[];
 const fetcher=async(url,options)=>{
  assert.equal(url,'https://api.telegram.org/bot'+token+'/getChat');
  assert.equal(options.redirect,'error');assert.equal(options.method,'POST');
  const input=JSON.parse(options.body);
  assert.deepEqual(Object.keys(input),['chat_id']);
  calls.push(input.chat_id);
  return reply({ok:true,result:results[calls.length-1]});
 };
 return {calls,fetcher};
}
test('verify both public identities and preserve separate preferences without touching source',async()=>{
 const {calls,fetcher}=fetchStub();
 const source=rows();
 const result=await resolveLegacyTelegram(source,fetcher);
 assert.deepEqual(calls,['@examplepublic','-1009876543210']);
 assert.deepEqual(result.receipt,{publicChannelsVerified:2,aliasesResolved:1,distinctNumericIdentifiers:true,noKnownPrivateOverlap:true,providerMessagesSent:0});
 assert.equal(source[0].social_config.credentials.tg_general_channels[0].chatId,'@examplepublic');
 const plan=JSON.parse(handoff.prepareLegacy({},result.rows).FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN);
 const telegram=plan.targets.filter(t=>t.provider==='telegram');
 assert.deepEqual(telegram.map(t=>t.settings.chat_ids[0]),['-1001234567890','-1009876543210']);
 assert.deepEqual(telegram.map(t=>t.daily),[{fixtures:true,results:false},{fixtures:false,results:true}]);
 for(const secret of [token,'@examplepublic','-1001234567890','@exampleprivate'])assert.ok(!JSON.stringify(result.receipt).includes(secret));
});
test('reject alias mismatch, private type, incorrect numeric ID, failed HTTP and oversized responses',async()=>{
 for(const [result,reason] of [[{...first,username:'different'},'telegram_alias_mismatch'],[{...first,type:'private'},'telegram_identity_not_confirmed'],[{...first,id:1},'telegram_identity_not_confirmed']]){
  await assert.rejects(resolveLegacyTelegram(rows(),fetchStub([result,second]).fetcher),new RegExp(reason));
 }
 await assert.rejects(resolveLegacyTelegram(rows(),fetchStub([first,{...second,id:-1001234567891}]).fetcher),/telegram_numeric_mismatch/);
 await assert.rejects(resolveLegacyTelegram(rows(),async()=>reply({ok:false},403)),/telegram_identity_not_confirmed/);
 await assert.rejects(resolveLegacyTelegram(rows(),async()=>new Response('x'.repeat(65537))),/telegram_identity_invalid_response/);
 await assert.rejects(resolveLegacyTelegram(rows(),async()=>{throw Error('secret '+token);}),/telegram_identity_transport_failed/);
});
test('reject duplicate resolved identities and known VIP overlaps; do not query private chats',async()=>{
 const dup=fetchStub([first,{...first,username:'exampleother'}]);
 await assert.rejects(resolveLegacyTelegram(rows({tg_general_channels:[publicOne,{...publicTwo,chatId:'@exampleother'}]}),dup.fetcher),/duplicate_resolved_telegram_destination/);
 for(const vip of ['-1001234567890','@EXAMPLEPUBLIC']){
  const {calls,fetcher}=fetchStub();
  await assert.rejects(resolveLegacyTelegram(rows({tg_vip_channels:[{chatId:vip}]}),fetcher),/telegram_public_private_overlap/);
  assert.deepEqual(calls,['@examplepublic','-1009876543210']);
 }
 const {calls,fetcher}=fetchStub();
 await assert.rejects(resolveLegacyTelegram(rows({tg_general_channels:[{...publicOne,chatId:'https://example.invalid'},publicTwo]}),fetcher),/telegram_identifier_invalid/);
 assert.deepEqual(calls,[]);
});
