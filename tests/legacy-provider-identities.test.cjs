const test=require('node:test');
const assert=require('node:assert/strict');
const {inspect}=require('../scripts/inspect-legacy-provider-identities.cjs');
const secret='testSecretCredential'.repeat(4);
const bot='123456789:abcdefghijklmnopqrstuvwx';
const rows=[{social_config:{credentials:{buffer_token:secret,buffer_x1_id:'x1',buffer_x2_id:'x2',buffer_fb1_id:'fbBuffer',fb1_id:'123456789',fb1_token:secret,telegram_bot_token:bot,tg_general_channels:[{chatId:'-1001234',wants_preview:true,wants_summary:false},{chatId:'-1005678',wants_preview:false,wants_summary:true}],tg_vip_channels:[]}}}];
function mock({overlap=false,disconnected=false,canPost=true,failBuffer=false}={}){
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url,init});
  assert.equal(init.redirect,'error');
  const body=init.body?JSON.parse(init.body):{};
  let data;
  if(url==='https://api.buffer.com'){
   assert.match(body.query,/^query /);assert.doesNotMatch(body.query,/mutation/);
   if(failBuffer)return new Response('{}',{status:401});
   if(body.query.includes('FactsportOrganizations'))data={data:{account:{organizations:[{id:'privateOrg'}]}}};
   else data={data:{channels:[{id:'x1',service:'twitter',serviceId:'external1',isDisconnected:disconnected,isLocked:false,isQueuePaused:false},{id:'x2',service:'twitter',serviceId:'external2',isDisconnected:false,isLocked:false,isQueuePaused:false},{id:'fbBuffer',service:'facebook',serviceId:overlap?'123456789':'external3',isDisconnected:false,isLocked:false,isQueuePaused:false}]}};
  }else if(url==='https://graph.facebook.com/v26.0/me?fields=id'){assert.equal(init.method,'GET');data={id:'123456789'};}
  else if(url.endsWith('/getChat'))data={ok:true,result:{id:Number(body.chat_id),type:'channel'}};
  else if(url.endsWith('/getMe'))data={ok:true,result:{id:123456789,is_bot:true}};
  else if(url.endsWith('/getChatMember'))data={ok:true,result:{user:{id:123456789},status:'administrator',can_post_messages:canPost}};
  else throw Error('unexpected request');
  return new Response(JSON.stringify(data),{status:200});
 };
 return {fetcher,calls};
}
test('read-only identity receipt verifies six mappings without exposing source identifiers',async()=>{
 const m=mock();
 const receipt=await inspect(rows,m.fetcher);
 assert.equal(receipt.buffer.verified,true);assert.equal(receipt.buffer.matchedChannels,3);
 assert.equal(receipt.meta.verified,true);assert.equal(receipt.meta.publishingPermissionVerified,false);
 assert.equal(receipt.telegram.verified,true);assert.deepEqual(receipt.telegram.slots.map(s=>[s.preview,s.summary]),[[true,false],[false,true]]);
 assert.equal(receipt.crossProviderFacebookOverlap,false);
 assert.equal(receipt.providerMessagesSent,0);assert.equal(receipt.make.webhookInvoked,false);
 const output=JSON.stringify(receipt);
 for(const value of [secret,bot,'privateOrg','external1','external3','123456789','-1001234','fbBuffer'])assert.ok(!output.includes(value));
 assert.ok(m.calls.every(x=>!/(sendMessage|sendPhoto|sendAnimation|\/feed|\/photos)/.test(x.url)));
});
test('duplicate Facebook identity is flagged and disconnected channels or missing Telegram permissions fail',async()=>{
 const duplicate=await inspect(rows,mock({overlap:true}).fetcher);assert.equal(duplicate.crossProviderFacebookOverlap,true);
 const blocked=await inspect(rows,mock({disconnected:true,canPost:false}).fetcher);assert.equal(blocked.buffer.verified,false);assert.equal(blocked.telegram.verified,false);
 assert.deepEqual(blocked.buffer.slots,[{slot:'buf_x1',identityConfirmed:true,disconnected:true,locked:false,queuePaused:false},{slot:'buf_x2',identityConfirmed:true,disconnected:false,locked:false,queuePaused:false},{slot:'buf_fb1',identityConfirmed:true,disconnected:false,locked:false,queuePaused:false}]);
 const failed=await inspect(rows,mock({failBuffer:true}).fetcher);assert.equal(failed.buffer.verified,false);assert.equal(failed.crossProviderFacebookOverlap,null);assert.equal(failed.meta.verified,true);
});
