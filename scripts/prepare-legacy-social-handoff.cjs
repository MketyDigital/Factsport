// Staging transition only. Secrets never returned in receipts or artifacts.
const fs=require('node:fs');
const {readLegacyRows}=require('./inspect-legacy-social-inventory.cjs');
const {prepare}=require('./prepare-staging-social-credentials.cjs');
const str=v=>typeof v==='string'?v.trim():'';
const id=v=>/^[A-Za-z0-9_-]{1,200}$/.test(str(v));
const page=v=>/^\d{5,30}$/.test(str(v));
const chat=v=>/^-[1-9]\d{1,19}$/.test(str(v));
const token=v=>/^[A-Za-z0-9._~-]{32,4096}$/.test(str(v));
const bot=v=>/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(str(v));
function prepareLegacy(base,rows){
 if(!Array.isArray(rows)||rows.length!==1||!rows[0]?.social_config?.credentials)throw Error('legacy_source_invalid');
 const cfg=rows[0].social_config,c=cfg.credentials;
 const targets=[],env={};
 for(const [key,value] of [['buf_x1',c.buffer_x1_id||c.buffer_x_id],['buf_x2',c.buffer_x2_id],['buf_fb1',c.buffer_fb1_id]]){
  if(!id(value)||!token(c.buffer_token))throw Error('reviewed_buffer_configuration_invalid');
  targets.push({key,provider:'buffer',settings:{profile_id:str(value)}});
 }
 if(new Set(targets.map(t=>t.settings.profile_id)).size!==3)throw Error('duplicate_buffer_destination');
 env.FACTSPORT_STAGING_BUFFER_API_KEY=str(c.buffer_token);
 if(!page(c.fb1_id)||!token(c.fb1_token)||str(c.fb1_token).length<40)throw Error('reviewed_facebook_configuration_invalid');
 env.FACTSPORT_STAGING_META_PAGE_1_ACCESS_TOKEN=str(c.fb1_token);
 targets.push({key:'fb1',provider:'meta',settings:{page_id:str(c.fb1_id)}});
 if(!bot(c.telegram_bot_token)||!Array.isArray(c.tg_general_channels)||c.tg_general_channels.length!==2)throw Error('reviewed_telegram_configuration_invalid');
 const chats=c.tg_general_channels;
 // Never infer numeric identities from aliases or copy VIP/free-tip channels.
 if(chats.some(x=>!chat(x?.chatId))||new Set(chats.map(x=>str(x.chatId))).size!==2)throw Error('numeric_public_telegram_ids_required');
 const preferences=chats.map(x=>({fixtures:x.wants_preview!==false,results:x.wants_summary!==false}));
 if(preferences.filter(x=>x.fixtures).length!==1||preferences.filter(x=>x.results).length!==1)throw Error('legacy_public_preferences_changed');
 env.FACTSPORT_STAGING_TELEGRAM_BOT_TOKEN=str(c.telegram_bot_token);
 chats.forEach((x,i)=>targets.push({key:'tg_public_'+(i+1),provider:'telegram',settings:{chat_ids:[str(x.chatId)]},daily:preferences[i]}));
 const next=prepare(base,env);
 const plan=JSON.stringify({version:1,source:'49094809647',targets});
 if(Object.hasOwn(next,'FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN')&&next.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN!==plan)throw Error('conflicting_destination_plan');
 return {...next,FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN:plan};
}
async function main(){
 const [,,input,output]=process.argv;
 if(process.env.GITHUB_REPOSITORY!=='MketyDigital/Factsport'||process.env.GITHUB_REF!=='refs/heads/refactor/factsport-v2'||process.env.FACTSPORT_LEGACY_SOCIAL_IMPORT!=='true'||!input||!output||input===output)throw Error('handoff_not_authorized');
 const base=JSON.parse(fs.readFileSync(input,'utf8'));
 const next=prepareLegacy(base,await readLegacyRows(process.env));
 // Mask the three dynamically sourced provider tokens before the deployment.
 for(const key of ['FACTSPORT_BUFFER_API_KEY','FACTSPORT_META_PAGE_1_ACCESS_TOKEN','FACTSPORT_TELEGRAM_BOT_TOKEN'])console.log('::add-mask::'+next[key]);
 fs.writeFileSync(output,JSON.stringify(next),{mode:0o600,flag:'wx'});
 console.log('Reviewed legacy direct-provider credentials and six destination mappings prepared; no publishing gates enabled.');
}
if(require.main===module)main().catch(()=>{console.error('STOP: Legacy provider handoff not prepared; source values and error details withheld.');process.exitCode=1;});
module.exports={prepareLegacy};
