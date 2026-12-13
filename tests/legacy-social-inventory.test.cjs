const test=require('node:test');
const assert=require('node:assert/strict');
const {inventory,load}=require('../scripts/inspect-legacy-social-inventory.cjs');
const privateValue='private-do-not-output-123';
const data=[{social_config:{credentials:{buffer_x_id:privateValue,buffer_token:privateValue,fb1_id:privateValue,fb1_token:privateValue,make_webhook_1:privateValue,telegram_bot_token:privateValue,tg_general_channels:[{chatId:privateValue,wants_preview:false},{chatId:privateValue,wants_summary:false}],tg_vip_channels:[{chatId:privateValue}]},events:{goals:{fb1:true,make2:false,tg_vip:true,arbitrary:privateValue},daily_preview:{tg_general:true}},templates:{goals:{fb1:privateValue}}}}];
test('inventory returns only known public destination presence, preferences and explicit event flags',()=>{
 const result=inventory(data);
 assert.deepEqual(result.destinations.buf_x1,{accountPresent:true,credentialPresent:true});
 assert.deepEqual(result.destinations.fb2,{accountPresent:false,credentialPresent:false});
 assert.deepEqual(result.telegram,{credentialPresent:true,publicChannelCount:2,previewPreferenceCount:1,summaryPreferenceCount:1});
 assert.deepEqual(result.savedPublicEventRoutes.goals,{fb1:true,make2:false});
 assert.deepEqual(result.savedPublicEventRoutes.daily_preview,{tg_general:true});
 assert.deepEqual(result.savedPublicEventRoutes.kickoff,{});
 assert.ok(!JSON.stringify(result).includes(privateValue));
 assert.ok(!JSON.stringify(result).includes('tg_vip'));
 for(const input of [[],[...data,...data],[{social_config:null}]])assert.throws(()=>inventory(input));
});
test('read-only request uses fixed origin and table, rejects redirects and bounds response',async()=>{
 const env={NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:privateValue};
 const result=await load(env,async(url,opts)=>{
  assert.equal(url.href,'https://example.supabase.co/rest/v1/site_settings?select=social_config&id=eq.1&limit=2');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Bearer '+privateValue);
  return new Response(JSON.stringify(data),{status:200});
 });
 assert.equal(result.sourceRows,1);
 for(const url of ['http://example.supabase.co','https://evil.invalid','https://example.supabase.co/path','https://example.supabase.co?token=x'])await assert.rejects(load({...env,NEXT_PUBLIC_SUPABASE_URL:url},()=>{throw Error('Unexpected call');}),/Unexpected legacy Supabase origin/);
 await assert.rejects(load(env,async()=>new Response('x'.repeat(262145),{status:200})),/exceeds inspection bound/);
 await assert.rejects(load(env,async()=>new Response(privateValue,{status:401})),/not accepted/);
});
