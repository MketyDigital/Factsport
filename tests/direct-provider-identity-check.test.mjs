import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDirectProviderIdentities} from '../lib/media/direct-provider-identity-check.mjs';
const bindings={FACTSPORT_BUFFER_API_KEY:'b'.repeat(64),FACTSPORT_META_PAGE_1_ACCESS_TOKEN:'m'.repeat(64),FACTSPORT_TELEGRAM_BOT_TOKEN:'123456789:'+'t'.repeat(32),FACTSPORT_BUFFER_ORGANIZATION_ID:'org1'};
const channels=[['buf_x1','buffer',{profile_id:'x1'}],['buf_x2','buffer',{profile_id:'x2'}],['buf_fb1','buffer',{profile_id:'fb1'}],['fb1','meta',{page_id:'123456789'}],['tg_public_1','telegram',{chat_ids:['-1001234567890']}],['tg_public_2','telegram',{chat_ids:['-1009876543210']}]].map(([channel_key,provider,settings])=>({channel_key,provider,settings,is_enabled:false,surface_scope:'public_media'}));
const reply=data=>new Response(JSON.stringify(data),{status:200});
const mock=async(url,options)=>{
 assert.equal(options.redirect,'error');
 if(url==='https://api.buffer.com'){
  assert.equal(options.headers.Authorization,'Bearer '+bindings.FACTSPORT_BUFFER_API_KEY);
  const {query}=JSON.parse(options.body);assert.match(query,/^query /);
  if(query.includes('FactsportOrganizations'))return reply({data:{account:{organizations:[{id:'org1'}]}}});
  return reply({data:{channels:['x1','x2','fb1'].map((id,i)=>({id,service:i===2?'facebook':'twitter',serviceId:i===2?'123456789':'external'+i,isDisconnected:false,isLocked:false,isQueuePaused:false}))}});
 }
 if(url.startsWith('https://graph.facebook.com/')){assert.equal(options.method,'GET');return reply({id:'123456789'});}
 const method=url.split('/').pop();assert.ok(['getMe','getChat','getChatMember'].includes(method));
 const body=JSON.parse(options.body);
 if(method==='getMe')return reply({ok:true,result:{id:123456789,is_bot:true}});
 if(method==='getChat')return reply({ok:true,result:{id:Number(body.chat_id),type:'channel'}});
 return reply({ok:true,result:{user:{id:123456789},status:'administrator',can_post_messages:body.chat_id==='-1001234567890'}});
};
test('read-only identity receipt exposes duplicate Facebook destination and Telegram posting rights',async()=>{
 const r=await inspectDirectProviderIdentities(channels,bindings,mock);
 assert.equal(r.buffer.authenticationConfirmed,true);assert.equal(r.buffer.organizationMatchesConfigured,true);
 assert.ok(r.buffer.channels.every(c=>c.identityConfirmed&&c.connected&&c.queueUnpaused));
 assert.equal(r.buffer.sameFacebookDestination,true);
 assert.equal(r.facebook.identityConfirmed,true);
 assert.equal(r.telegram.botAuthenticated,true);
 assert.deepEqual(r.telegram.channels.map(c=>c.postingPermissionConfirmed),[true,false]);
 assert.equal(r.providerMessagesSent,0);
 for(const v of Object.values(bindings))assert.ok(!JSON.stringify(r).includes(v));
 assert.ok(!JSON.stringify(r).includes('123456789'));
});
test('fail closed for enabled or invalid destinations and unavailable provider',async()=>{
 await assert.rejects(inspectDirectProviderIdentities(channels.map((c,i)=>i===0?{...c,is_enabled:true}:c),bindings,mock),/reviewed_destination_inventory_required/);
 const r=await inspectDirectProviderIdentities(channels,bindings,async()=>{throw Error('private provider message');});
 assert.equal(r.buffer.authenticationConfirmed,false);assert.equal(r.facebook.identityConfirmed,false);assert.equal(r.telegram.botAuthenticated,false);
 assert.equal(r.providerMessagesSent,0);
});
