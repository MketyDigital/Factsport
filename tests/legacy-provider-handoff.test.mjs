import test from 'node:test';
import assert from 'node:assert/strict';
import handoff from '../scripts/prepare-legacy-social-handoff.cjs';
import {parseLegacyDestinationPlan,planLegacyDestinationChanges,destinationReviewKey} from '../lib/media/legacy-destination-restore.mjs';
const {prepareLegacy}=handoff;
const c={buffer_x_id:'bufferX1',buffer_x2_id:'bufferX2',buffer_fb1_id:'bufferFB1',buffer_token:'b'.repeat(64),fb1_id:'123456789012',fb1_token:'f'.repeat(64),telegram_bot_token:'123456789:'+'t'.repeat(32),tg_general_channels:[{chatId:'-1001234567890',wants_preview:true,wants_summary:false},{chatId:'-1009876543210',wants_preview:false,wants_summary:true}],tg_vip_channels:[{chatId:'-1003333333333'}],make_webhook_1:'https://example.invalid/private-hook',fb2_token:'do-not-transfer',betting_partner_link:'https://example.invalid/private'};
const rows=credentials=>[{social_config:{credentials}}];
const base={FACTSPORT_STAGING_TOKEN:'existing',FACTSPORT_MEDIA_AI_AUTOMATION_READY:'true'};
const staged=prepareLegacy(base,rows(c));
const raw=staged.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN;
const plan=parseLegacyDestinationPlan(raw);
const channels=plan.targets.map((t,i)=>({id:'id-'+i,channel_key:t.key,provider:t.provider,settings:{},is_enabled:false,supports_media:false,surface_scope:'public_media'}));
const routes=channels.flatMap(ch=>['daily_fixtures','daily_results'].map(event_key=>({channel_id:ch.id,event_key,is_enabled:false})));
test('only reviewed direct credentials and six public destinations are prepared',()=>{
 assert.equal(staged.FACTSPORT_BUFFER_API_KEY,c.buffer_token);
 assert.equal(staged.FACTSPORT_BUFFER_TRANSPORT,'direct');
 assert.equal(staged.FACTSPORT_META_PAGE_1_ACCESS_TOKEN,c.fb1_token);
 assert.equal(staged.FACTSPORT_TELEGRAM_BOT_TOKEN,c.telegram_bot_token);
 assert.equal(staged.FACTSPORT_STAGING_TOKEN,'existing');
 assert.equal(staged.FACTSPORT_MEDIA_AI_AUTOMATION_READY,'true');
 assert.equal(plan.targets.length,6);
 assert.equal(plan.targets.find(t=>t.key==='buf_x1').settings.profile_id,'bufferX1');
 assert.deepEqual(plan.targets.filter(t=>t.provider==='telegram').map(t=>t.daily),[{fixtures:true,results:false},{fixtures:false,results:true}]);
 for(const v of [c.buffer_token,c.fb1_token,c.telegram_bot_token,c.make_webhook_1,c.tg_vip_channels[0].chatId,c.fb2_token,c.betting_partner_link])assert.ok(!raw.includes(v));
 assert.ok(!JSON.stringify(staged).includes(c.make_webhook_1));
 assert.ok(!Object.keys(staged).some(k=>/SOCIAL_.*_READY|MATCH_SOCIAL_.*_READY/.test(k)));
 assert.equal(Object.keys(base).length,2);
});
test('missing, changed or conflicting source configuration fails closed',()=>{
 for(const patch of [{buffer_token:''},{buffer_x2_id:'bufferX1'},{fb1_id:'invalid'},{telegram_bot_token:'invalid'},{tg_general_channels:[{chatId:'@example'}]},{tg_general_channels:[{chatId:'@example'},{chatId:'-1009876543210'}]},{tg_general_channels:[{chatId:'-1001234567890'},{chatId:'-1009876543210'}]}])assert.throws(()=>prepareLegacy(base,rows({...c,...patch})));
 assert.throws(()=>prepareLegacy({...base,FACTSPORT_BUFFER_API_KEY:'other'},rows(c)),/Conflicting/);
 const bad=JSON.parse(raw);bad.targets[0].settings.token='secret';assert.equal(parseLegacyDestinationPlan(JSON.stringify(bad)),null);
});
test('restore only empty disabled slots, preserve existing edits, and reject stale reviews',async()=>{
 const changes=planLegacyDestinationChanges(plan,channels,routes);
 assert.equal(changes.length,6);
 assert.deepEqual(changes.filter(x=>x.provider==='telegram').map(x=>x.daily),[['daily_fixtures'],['daily_results']]);
 const applied=channels.map(ch=>({...ch,settings:changes.find(x=>x.channelId===ch.id).settings}));
 assert.deepEqual(planLegacyDestinationChanges(plan,applied,routes),[]);
 assert.notEqual(await destinationReviewKey(changes),await destinationReviewKey([]));
 assert.equal(await destinationReviewKey(changes),await destinationReviewKey(JSON.parse(JSON.stringify(changes))));
 for(const bad of [
 channels.map((ch,i)=>i===0?{...ch,is_enabled:true}:ch),
 channels.map((ch,i)=>i===0?{...ch,settings:{profile_id:'different'}}:ch),
 channels.slice(1),
 [...channels,{id:'legacy',provider:'telegram',channel_key:'tg_general',settings:{chat_ids:['-1001234567890']},is_enabled:false,surface_scope:'public_media'}]
 ])assert.throws(()=>planLegacyDestinationChanges(plan,bad,routes));
 assert.throws(()=>planLegacyDestinationChanges(plan,channels,routes.map(r=>r.channel_id==='id-4'&&r.event_key==='daily_fixtures'?{...r,is_enabled:true}:r)),/daily_route_changed/);
});

test('failure diagnostics expose fixed reason codes and booleans only',()=>{
 const report=handoff.diagnoseLegacy(rows(c));
 assert.equal(report.buffer.credentialFormatAccepted,true);
 assert.equal(report.telegram.numericIdentifiersAccepted,true);
 const bad=handoff.diagnoseLegacy(rows({...c,buffer_token:'short-private-token',tg_general_channels:[{chatId:'@privatechannel',wants_preview:true,wants_summary:false},c.tg_general_channels[1]]}));
 assert.equal(bad.buffer.credentialFormatAccepted,false);
 assert.equal(bad.telegram.numericIdentifiersAccepted,false);
 assert.equal(bad.telegram.usernameAliasPresent,true);
 for(const value of [c.buffer_token,c.fb1_token,c.telegram_bot_token,'short-private-token','@privatechannel',c.fb1_id])assert.ok(!JSON.stringify(bad).includes(value));
 assert.equal(handoff.safeFailure(Error('numeric_public_telegram_ids_required')),'numeric_public_telegram_ids_required');
 assert.equal(handoff.safeFailure(Error('Conflicting staging binding: FACTSPORT_BUFFER_API_KEY')),'conflicting_explicit_staging_credential');
 assert.equal(handoff.safeFailure(Error('private secret '+c.buffer_token)),'unclassified_handoff_failure');
 assert.deepEqual(handoff.diagnoseLegacy([]),{sourceValid:false});
});
