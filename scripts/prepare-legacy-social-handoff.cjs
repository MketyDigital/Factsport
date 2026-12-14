// Staging transition only. Secrets never returned in receipts or artifacts.
const fs=require('node:fs');
const {readLegacyRows}=require('./inspect-legacy-social-inventory.cjs');
const {prepare}=require('./prepare-staging-social-credentials.cjs');
const {resolveLegacyTelegram}=require('./resolve-legacy-telegram.cjs');
const {discoverBufferOrganization}=require('./discover-buffer-organization.cjs');
const str=v=>typeof v==='string'?v.trim():'';
const id=v=>/^[A-Za-z0-9_-]{1,200}$/.test(str(v));
const page=v=>/^\d{5,30}$/.test(str(v));
const chat=v=>/^-[1-9]\d{1,19}$/.test(str(v));
const token=v=>/^[A-Za-z0-9._~-]{32,4096}$/.test(str(v));
const bot=v=>/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(str(v));
// Report only fixed booleans. Never print source values, token lengths, hashes,
// account identifiers, provider URLs or caught exception messages.
function diagnoseLegacy(rows){
 const c=rows?.length===1?rows[0]?.social_config?.credentials:null;
 if(!c||typeof c!=='object'||Array.isArray(c))return {sourceValid:false};
 const ids=[c.buffer_x1_id||c.buffer_x_id,c.buffer_x2_id,c.buffer_fb1_id];
 const chats=Array.isArray(c.tg_general_channels)?c.tg_general_channels:[];
 const numeric=chats.length===2&&chats.every(x=>chat(x?.chatId));
 const alias=chats.some(x=>/^@[A-Za-z0-9_]{5,32}$/.test(str(x?.chatId)));
 return {sourceValid:true,
  buffer:{credentialFormatAccepted:token(c.buffer_token),x1IdentifierAccepted:id(ids[0]),x2IdentifierAccepted:id(ids[1]),facebook1IdentifierAccepted:id(ids[2]),distinctIdentifiers:new Set(ids.map(str)).size===3},
  facebook:{credentialFormatAccepted:token(c.fb1_token)&&str(c.fb1_token).length>=40,pageIdentifierAccepted:page(c.fb1_id)},
  telegram:{credentialFormatAccepted:bot(c.telegram_bot_token),twoPublicChannels:chats.length===2,numericIdentifiersAccepted:numeric,usernameAliasPresent:alias,distinctNumericIdentifiers:numeric&&new Set(chats.map(x=>str(x.chatId))).size===2,previewPreferenceMatches:chats.filter(x=>x?.wants_preview!==false).length===1,summaryPreferenceMatches:chats.filter(x=>x?.wants_summary!==false).length===1}
 };
}
const safeReasons=new Set(['legacy_source_invalid','reviewed_buffer_configuration_invalid','duplicate_buffer_destination','reviewed_facebook_configuration_invalid','reviewed_telegram_configuration_invalid','numeric_public_telegram_ids_required','legacy_public_preferences_changed','conflicting_destination_plan','handoff_not_authorized','telegram_identity_transport_failed','telegram_identity_not_confirmed','telegram_identity_invalid_response','telegram_alias_mismatch','telegram_numeric_mismatch','telegram_identifier_invalid','telegram_private_boundary_unconfirmed','duplicate_resolved_telegram_destination','telegram_public_private_overlap']);
function safeFailure(error){
 if(safeReasons.has(error?.message))return error.message;
 if(/^Conflicting staging binding: FACTSPORT_(?:BUFFER_API_KEY|BUFFER_TRANSPORT|META_PAGE_1_ACCESS_TOKEN|TELEGRAM_BOT_TOKEN)$/.test(error?.message||''))return 'conflicting_explicit_staging_credential';
 return 'unclassified_handoff_failure';
}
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
 const rows=await readLegacyRows(process.env);
 let next;
 try{
  const resolved=await resolveLegacyTelegram(rows);
  next=prepareLegacy(base,resolved.rows);
  console.log(JSON.stringify({telegramResolution:resolved.receipt}));
 }
 catch(error){console.log(JSON.stringify({legacyHandoffDiagnostic:diagnoseLegacy(rows)},null,2));throw error;}
 // Read-only account lookup. A missing/ambiguous organization is explicitly
 // reported; it does not authorize an unverified media destination.
 const organization=await discoverBufferOrganization(next);
 if(organization){next.FACTSPORT_BUFFER_ORGANIZATION_ID=organization;console.log('::add-mask::'+organization);}
 else delete next.FACTSPORT_BUFFER_ORGANIZATION_ID;
 console.log(JSON.stringify({bufferXArtworkOrganizationVerified:Boolean(organization),providerMessagesSent:0}));
 // Mask the three dynamically sourced provider tokens before the deployment.
 for(const key of ['FACTSPORT_BUFFER_API_KEY','FACTSPORT_META_PAGE_1_ACCESS_TOKEN','FACTSPORT_TELEGRAM_BOT_TOKEN'])console.log('::add-mask::'+next[key]);
 fs.writeFileSync(output,JSON.stringify(next),{mode:0o600,flag:'wx'});
 console.log('Reviewed legacy direct-provider credentials and six destination mappings prepared; no publishing gates enabled.');
}
async function diagnose(resolve=false){
 if(process.env.GITHUB_REPOSITORY!=='MketyDigital/Factsport'||process.env.GITHUB_REF!=='refs/heads/refactor/factsport-v2'||process.env.FACTSPORT_LEGACY_SOCIAL_DIAGNOSTIC!=='true')throw Error('handoff_not_authorized');
 const rows=await readLegacyRows(process.env);
 const report=diagnoseLegacy(rows);
 let validation='accepted',telegramResolution=null;
 try{
  const resolved=resolve?await resolveLegacyTelegram(rows):null;
  if(resolved)telegramResolution=resolved.receipt;
  prepareLegacy({},resolved?resolved.rows:rows);
 }catch(error){validation=safeFailure(error);}
 console.log(JSON.stringify({legacyHandoffDiagnostic:report,telegramResolution,validation,deployPerformed:false,credentialsTransferred:false},null,2));
}
if(require.main===module)(process.argv[2]==='--diagnose'||process.argv[2]==='--resolve-telegram'?diagnose(process.argv[2]==='--resolve-telegram'):main()).catch(error=>{console.error('STOP: Legacy provider handoff not prepared; reason='+safeFailure(error)+'; source values withheld.');process.exitCode=1;});
module.exports={prepareLegacy,diagnoseLegacy,safeFailure};
