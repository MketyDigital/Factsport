const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {reviewedPlan}=require('../scripts/prepare-reviewed-legacy-enable.cjs');
const enabled={goals:['buf_x1','buf_x2','fb1','make1'],lineups:['buf_x1','fb1','make1'],kickoff:['buf_x1','buf_x2','fb1','make1'],fulltime:['buf_x1','buf_x2','fb1','make1'],halftime:['buf_x1','fb1','make1'],var_overturn:['buf_x1','fb1','make1'],penalty_awarded:['fb1','make1'],daily_preview:['buf_fb1','fb2','make1','tg_general'],daily_summary:['buf_fb1','fb2','make1','tg_general']};
const keys=['buf_x1','buf_x2','buf_fb1','buf_fb2','fb1','fb2','make1','make2','tg_general'];
function rows(){return [{social_config:{credentials:{buffer_x1_id:'x1',buffer_x2_id:'x2',buffer_fb1_id:'facebook1',buffer_token:'a'.repeat(64),fb1_id:'123456',fb1_token:'b'.repeat(64),telegram_bot_token:'123456789:abcdefghijklmnopqrstuvwx',tg_general_channels:[{chatId:'-10012345',wants_preview:true,wants_summary:true},{chatId:'-10098765',wants_preview:false,wants_summary:false}]},events:Object.fromEntries(Object.entries(enabled).map(([k,list])=>[k,Object.fromEntries(keys.map(key=>[key,list.includes(key)]))]))}}];}
test('reviewed current legacy source is accepted without copying any provider credentials',async()=>{
 const input=rows(),plan=await reviewedPlan(input);
 assert.equal(plan.targets.length,6);
 assert.deepEqual(plan.targets.filter(t=>t.daily).map(t=>t.daily),[{fixtures:true,results:true},{fixtures:false,results:false}]);
 for(const token of [input[0].social_config.credentials.buffer_token,input[0].social_config.credentials.fb1_token,input[0].social_config.credentials.telegram_bot_token])assert.ok(!JSON.stringify(plan).includes(token));
 for(const event of ['goals','daily_preview']){
  const changed=rows();changed[0].social_config.events[event].fb1=!changed[0].social_config.events[event].fb1;
  await assert.rejects(()=>reviewedPlan(changed),/legacy_.*preferences_changed/);
 }
 const changed=rows();changed[0].social_config.events.goals.tg_general=true;
 await assert.rejects(()=>reviewedPlan(changed),/legacy_live_preferences_changed/);
});
test('owner enablement retains existing restored route flags, verifies destination identity and leaves both execution gates closed',()=>{
 const source=fs.readFileSync('workers/factsport-media-release-control.ts','utf8');
 const body=source.slice(source.indexOf("if(action==='prepare-legacy')"),source.indexOf('const [policy]=await tx'));
 assert.match(body,/control.capture_enabled!==false\|\|control.dispatch_enabled!==false/);
 assert.match(body,/existing_destination_mapping_mismatch/);
 assert.match(body,/planLegacyMatchRouteRestore\(channels,routes\).length/);
 assert.match(body,/saved_standalone_daily_flags_differ/);
 assert.doesNotMatch(body,/UPDATE public\.media_social_event_routes|SET settings=|UPDATE public\.media_social_capture_control/);
 assert.match(body,/captureEnabled:false,dispatchEnabled:false/);
 assert.match(body,/providerMessagesSent:0/);
});
