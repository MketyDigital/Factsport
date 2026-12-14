// One-time transfer ONLY. Never print Telegram identities, credentials or templates.
const fs=require('node:fs');
const {readLegacyRows}=require('../../scripts/inspect-legacy-social-inventory.cjs');
const {resolveLegacyTelegram}=require('../../scripts/resolve-legacy-telegram.cjs');
const numeric=/^-[1-9]\d{1,19}$/;
const alias=/^@[A-Za-z0-9_]{5,32}$/;
const asId=v=>typeof v==='string'?v.trim():Number.isSafeInteger(v)?String(v):'';
const safeLink=value=>{
 if(typeof value!=='string'||!value.trim())return undefined;
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||value.length>500)throw Error('invalid_link');
 if(['factsport.pages.dev','predict.factsport.com','tv.factsport.com'].includes(u.hostname))return undefined;
 return u.href;
};
async function main(){
 const target=process.argv[2];if(!target)throw Error('output_required');
 const result=await resolveLegacyTelegram(await readLegacyRows(process.env));
 const cfg=result.rows[0].social_config,c=cfg.credentials;
 const token=c.telegram_bot_token;
 if(!/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(token)||!process.env.GEMINI_API_KEY)throw Error('missing_credential');
 const publics=c.tg_general_channels.map(x=>({id:asId(x.chatId),link:safeLink(x.link)}));
 const privateRows=c.tg_vip_channels;
 if(!Array.isArray(privateRows)||privateRows.length<1||privateRows.length>20)throw Error('private_destinations_missing');
 const privates=[];
 for(const item of privateRows){
  const requested=asId(item.chatId);if(!numeric.test(requested)&&!alias.test(requested))throw Error('invalid_private_identity');
  const response=await fetch('https://api.telegram.org/bot'+token+'/getChat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:requested}),redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('private_identity_unconfirmed');
  const data=await response.json(),chat=data.result,id=asId(chat?.id);
  if(data.ok!==true||!numeric.test(id)||!['channel','group','supergroup'].includes(chat.type)||numeric.test(requested)&&id!==requested||alias.test(requested)&&!([chat.username,...(chat.active_usernames||[])].some(v=>'@'+String(v).toLowerCase()===requested.toLowerCase())))throw Error('private_identity_mismatch');
  privates.push({id});
 }
 const all=[...publics,...privates];
 if(publics.length!==2||all.some(x=>!numeric.test(x.id))||new Set(all.map(x=>x.id)).size!==all.length)throw Error('audience_overlap');
 const template=cfg.templates?.free_tips?.tg_general;
 const config={public:publics,private:privates,...(typeof template==='string'&&template.length<=2500?{template}:{})};
 const secrets={TELEGRAM_BOT_TOKEN:token,GEMINI_API_KEY:process.env.GEMINI_API_KEY,PRO_ANALYSIS_CONFIG:JSON.stringify(config)};
 fs.writeFileSync(target,JSON.stringify(secrets),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({publicSlots:2,privateSlotCount:privates.length,configurationImported:true,providerMessagesSent:0}));
}
main().catch(()=>{console.error('STOP: Telegram configuration import unconfirmed. Private details withheld.');process.exitCode=1;});
