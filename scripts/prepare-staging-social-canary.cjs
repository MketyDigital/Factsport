// Staging deployment flags only. Never contact a provider or mutate SQL.
const fs=require('node:fs');
const token=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{32,4096}$/.test(v);
// Match the existing operator authentication contract; do not rotate its credential.
const operatorToken=v=>typeof v==='string'&&v.length>=32&&v.length<=4096;
const bot=v=>typeof v==='string'&&/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
function prepare(base,mode,dispatcherId,schedulerEnabled=false,automationId,telegramMotion=false){
 if(!base||typeof base!=='object'||Array.isArray(base)||!['off','facebook-telegram','release-prepared'].includes(mode))throw Error('Invalid staging canary configuration');
 const release=mode==='release-prepared';
 const armed=mode!=='off';
 if(typeof telegramMotion!=='boolean'||telegramMotion&&!release)throw Error('Motion requires explicit release preparation');
 if(release&&!id(automationId))throw Error('automation_binding_invalid');
 if(release&&!token(base.FACTSPORT_MEDIA_AUTOMATION_TOKEN))throw Error('automation_credential_invalid');
 if(typeof schedulerEnabled!=='boolean')throw Error('Invalid scheduler activation switch');
 if(schedulerEnabled){
  if(!/^[a-f0-9]{64}$/.test(base.FACTSPORT_EDITORIAL_SCHEDULER_TOKEN||''))throw Error('scheduler_credential_invalid');
  if(!operatorToken(base.FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN))throw Error('operator_credential_invalid');
  if(base.FACTSPORT_EDITORIAL_SCHEDULER_TOKEN===base.FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN)throw Error('scheduler_credential_not_independent');
  if(base.FACTSPORT_MEDIA_AI_AUTOMATION_READY!=='true')throw Error('operator_readiness_disabled');
 }
 if(armed){
  if(!id(dispatcherId))throw Error('dispatcher_binding_invalid');
  if(!token(base.FACTSPORT_SOCIAL_DISPATCH_TOKEN))throw Error('dispatcher_credential_invalid');
  if(!token(base.FACTSPORT_META_PAGE_1_ACCESS_TOKEN)||base.FACTSPORT_META_PAGE_1_ACCESS_TOKEN.length<40)throw Error('meta_credential_invalid');
  if(!bot(base.FACTSPORT_TELEGRAM_BOT_TOKEN))throw Error('telegram_credential_invalid');
 }
 // A prepared release opens runtime readiness only. Database and Azure
 // switches are independently controlled. Ordinary deploys disarm everything.
 const buffer=release&&base.FACTSPORT_BUFFER_TRANSPORT==='direct'&&token(base.FACTSPORT_BUFFER_API_KEY);
 const bufferMedia=buffer&&/^[A-Za-z0-9_-]{1,200}$/.test(base.FACTSPORT_BUFFER_ORGANIZATION_ID||'');
 const flags={
  FACTSPORT_SOCIAL_CANARY_ONLY:armed&&!release,
  FACTSPORT_SOCIAL_RELEASE_PREPARED:release,
  FACTSPORT_SOCIAL_DISPATCH_READY:armed,
  FACTSPORT_SOCIAL_PROVIDER_META_READY:armed,
  FACTSPORT_SOCIAL_PROVIDER_TELEGRAM_READY:armed,
  FACTSPORT_SOCIAL_MEDIA_META_READY:armed,
  FACTSPORT_SOCIAL_MEDIA_TELEGRAM_READY:armed,
  FACTSPORT_SOCIAL_PROVIDER_BUFFER_READY:buffer,
  FACTSPORT_SOCIAL_MEDIA_BUFFER_READY:bufferMedia,
  FACTSPORT_SOCIAL_PROVIDER_MAKE_READY:false,
  FACTSPORT_SOCIAL_MEDIA_MAKE_READY:false,
  FACTSPORT_MEDIA_AUTOMATION_READY:release,
  FACTSPORT_MATCH_SOCIAL_DISPATCH_READY:release,
  FACTSPORT_MATCH_SOCIAL_TELEGRAM_MOTION_READY:telegramMotion,
  FACTSPORT_EDITORIAL_SCHEDULER_READY:schedulerEnabled
 };
 return {...base,...Object.fromEntries(Object.entries(flags).map(([key,value])=>[key,String(value)]))};
}
const safeReasons=new Set(['automation_binding_invalid','automation_credential_invalid','scheduler_credential_invalid','operator_credential_invalid','scheduler_credential_not_independent','operator_readiness_disabled','dispatcher_binding_invalid','dispatcher_credential_invalid','meta_credential_invalid','telegram_credential_invalid']);
const safeFailure=error=>safeReasons.has(error?.message)?error.message:'configuration_or_file_error';
if(require.main===module){
 try{
  const [, ,input,output]=process.argv;
  if(!input||!output||input===output)throw Error('Separate input and output required');
  const next=prepare(JSON.parse(fs.readFileSync(input,'utf8')),process.env.FACTSPORT_STAGING_SOCIAL_CANARY_MODE||'off',process.env.FACTSPORT_SOCIAL_DISPATCHER_HYPERDRIVE_ID,process.env.FACTSPORT_STAGING_EDITORIAL_SCHEDULER==='true',process.env.FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE_ID,process.env.FACTSPORT_STAGING_TELEGRAM_MOTION==='true');
  fs.writeFileSync(output,JSON.stringify(next),{mode:0o600,flag:'wx'});
  console.log('Staging social mode prepared: '+(next.FACTSPORT_SOCIAL_RELEASE_PREPARED==='true'?'release prepared; database gates remain separate':next.FACTSPORT_SOCIAL_CANARY_ONLY==='true'?'explicit single publication only':'off')+'. No provider request made.');
 }catch(error){console.error('STOP: Staging social mode could not be prepared; reason='+safeFailure(error)+'; private details withheld.');process.exitCode=1;}
}
module.exports={prepare,safeFailure};
