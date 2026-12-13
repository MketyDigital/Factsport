// Resolve only the two previously reviewed general-public Telegram chats.
// No sendMessage, edits, membership changes, or credential output.
const alias=/^@[A-Za-z0-9_]{5,32}$/;
const numeric=/^-[1-9]\d{1,19}$/;
const bot=/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/;
const normalize=v=>typeof v==='string'?v.trim():Number.isSafeInteger(v)?String(v):'';
async function getPublicChat(token,identifier,fetcher){
 let response;
 try{
  response=await fetcher('https://api.telegram.org/bot'+token+'/getChat',{
   method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({chat_id:identifier}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
  });
 }catch{throw Error('telegram_identity_transport_failed');}
 if(response.status!==200||!response.body)throw Error('telegram_identity_not_confirmed');
 let data;
 try{
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('bound');chunks.push(Buffer.from(value));}
  }finally{await reader.cancel().catch(()=>{});}
  data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{throw Error('telegram_identity_invalid_response');}
 const chat=data?.result;
 if(data?.ok!==true||!Number.isSafeInteger(chat?.id)||!numeric.test(String(chat.id))||!['channel','supergroup','group'].includes(chat.type))throw Error('telegram_identity_not_confirmed');
 const names=[chat.username,...(Array.isArray(chat.active_usernames)?chat.active_usernames:[])].filter(n=>typeof n==='string'&&alias.test('@'+n)).map(n=>'@'+n.toLowerCase());
 if(alias.test(identifier)&&(!['channel','supergroup'].includes(chat.type)||!names.includes(identifier.toLowerCase())))throw Error('telegram_alias_mismatch');
 if(numeric.test(identifier)&&String(chat.id)!==identifier)throw Error('telegram_numeric_mismatch');
 return {id:String(chat.id),names};
}
async function resolveLegacyTelegram(rows,fetcher=fetch){
 const cfg=rows?.length===1?rows[0]?.social_config:null,c=cfg?.credentials;
 const chats=c?.tg_general_channels,token=normalize(c?.telegram_bot_token);
 if(!bot.test(token)||!Array.isArray(chats)||chats.length!==2)throw Error('reviewed_telegram_configuration_invalid');
 const ids=chats.map(ch=>normalize(ch?.chatId));
 if(ids.some(x=>!numeric.test(x)&&!alias.test(x)))throw Error('telegram_identifier_invalid');
 if(chats.filter(x=>x?.wants_preview!==false).length!==1||chats.filter(x=>x?.wants_summary!==false).length!==1)throw Error('legacy_public_preferences_changed');
 // Compare private identifiers in memory only. Do not look up or import
 // private channels, or return their identifiers in any receipt.
 const vip=c.tg_vip_channels;
 if(vip!==undefined&&!Array.isArray(vip))throw Error('telegram_private_boundary_unconfirmed');
 const privateIds=(vip||[]).map(x=>normalize(x?.chatId).toLowerCase());
 if(privateIds.some(x=>!numeric.test(x)&&!alias.test(x)))throw Error('telegram_private_boundary_unconfirmed');
 const found=[];
 for(const identifier of ids)found.push(await getPublicChat(token,identifier,fetcher));
 if(new Set(found.map(x=>x.id)).size!==2)throw Error('duplicate_resolved_telegram_destination');
 if(found.some(x=>privateIds.includes(x.id)||x.names.some(n=>privateIds.includes(n))))throw Error('telegram_public_private_overlap');
 const updated=chats.map((ch,i)=>({...ch,chatId:found[i].id}));
 return {rows:[{...rows[0],social_config:{...cfg,credentials:{...c,tg_general_channels:updated}}}],
  receipt:{publicChannelsVerified:2,aliasesResolved:ids.filter(x=>alias.test(x)).length,distinctNumericIdentifiers:true,noKnownPrivateOverlap:true,providerMessagesSent:0}};
}
module.exports={resolveLegacyTelegram};
