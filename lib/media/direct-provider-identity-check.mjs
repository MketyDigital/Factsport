// Read-only provider account verification, never a readiness/activation write.
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
const numeric=v=>typeof v==='string'&&/^-[1-9]\d{1,19}$/.test(v);
async function jsonRequest(fetcher,url,options){
 try{
  const r=await fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(r.status!==200||!r.body)return null;
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>256*1024)return null;chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const result=JSON.parse(new TextDecoder().decode(bytes));
  return result&&typeof result==='object'&&!Array.isArray(result)?result:null;
 }catch{return null;}
}
const safe=(v)=>v===true;
const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
const allowedKeys=['buf_x1','buf_x2','buf_fb1','fb1','tg_public_1','tg_public_2'];
export async function inspectDirectProviderIdentities(channels,bindings,fetcher=fetch){
 const targets=allowedKeys.map(key=>channels.find(c=>c.channel_key===key));
 if(targets.some((c,i)=>!c||c.is_enabled!==false||c.surface_scope!=='public_media'||c.provider!==(i<3?'buffer':i===3?'meta':'telegram')))throw Error('reviewed_destination_inventory_required');
 const [x1,x2,fb,meta,tg1,tg2]=targets;
 const bufferTargets=[x1,x2,fb];
 const bufferKey=bindings.FACTSPORT_BUFFER_API_KEY;
 const metaToken=bindings.FACTSPORT_META_PAGE_1_ACCESS_TOKEN;
 const botToken=bindings.FACTSPORT_TELEGRAM_BOT_TOKEN;
 const profileIds=bufferTargets.map(c=>c.settings?.profile_id);
 const pageId=meta.settings?.page_id;
 const chats=[tg1,tg2].map(c=>Array.isArray(c.settings?.chat_ids)&&c.settings.chat_ids.length===1?c.settings.chat_ids[0]:null);
 if(!profileIds.every(validId)||new Set(profileIds).size!==3||typeof pageId!=='string'||!/^\d{5,30}$/.test(pageId)||!chats.every(numeric)||new Set(chats).size!==2)throw Error('save_reviewed_destinations_first');
 const report={buffer:{authenticationConfirmed:false,organizationResolved:false,organizationMatchesConfigured:false,channels:bufferTargets.map(c=>({key:c.channel_key,identityConfirmed:false,connected:false,queueUnpaused:false})),sameFacebookDestination:null},facebook:{identityConfirmed:false},telegram:{botAuthenticated:false,channels:[tg1,tg2].map(c=>({key:c.channel_key,identityConfirmed:false,postingPermissionConfirmed:false}))},providerMessagesSent:0};
 const buffer=async()=>{
  if(typeof bufferKey!=='string'||!/^[A-Za-z0-9._~-]{32,4096}$/.test(bufferKey))return;
  const query=async q=>{const data=await jsonRequest(fetcher,'https://api.buffer.com',post({query:q},bufferKey));return data&&!data.errors?.length?data.data:null;};
  const orgs=(await query('query FactsportOrganizations { account { organizations { id } } }'))?.account?.organizations;
  if(!Array.isArray(orgs)||!orgs.length||orgs.length>10||!orgs.every(o=>validId(o?.id))||new Set(orgs.map(o=>o.id)).size!==orgs.length)return;
  report.buffer.authenticationConfirmed=true;
  const matches=[];
  for(const org of orgs){
   const rows=(await query('query FactsportChannels { channels(input: { organizationId: '+JSON.stringify(org.id)+' }) { id service serviceId isDisconnected isLocked isQueuePaused } }'))?.channels;
   if(!Array.isArray(rows)||rows.length>200)return;
   for(const row of rows)if(profileIds.includes(row?.id))matches.push({...row,orgId:org.id});
  }
  const matched=profileIds.map(id=>matches.filter(r=>r.id===id));
  for(let i=0;i<3;i++){
   const row=matched[i].length===1?matched[i][0]:null;
   const identityConfirmed=!!row&&(i<2?['twitter','x'].includes(String(row.service).toLowerCase()):String(row.service).toLowerCase()==='facebook');
   report.buffer.channels[i]={key:bufferTargets[i].channel_key,identityConfirmed,connected:identityConfirmed&&row.isDisconnected===false&&row.isLocked===false,queueUnpaused:identityConfirmed&&row.isQueuePaused===false};
  }
  if(report.buffer.channels.every(c=>c.identityConfirmed)&&new Set(matched.map(rows=>rows[0].orgId)).size===1){
   report.buffer.organizationResolved=true;
   report.buffer.organizationMatchesConfigured=bindings.FACTSPORT_BUFFER_ORGANIZATION_ID===matched[0][0].orgId;
  }
  if(report.buffer.channels[2].identityConfirmed&&typeof matched[2][0].serviceId==='string')report.buffer.sameFacebookDestination=matched[2][0].serviceId===pageId;
 };
 const facebook=async()=>{
  if(typeof metaToken!=='string'||!/^[A-Za-z0-9._~-]{40,4096}$/.test(metaToken))return;
  const version=typeof bindings.FACTSPORT_META_GRAPH_API_VERSION==='string'&&/^v\d{1,2}\.0$/.test(bindings.FACTSPORT_META_GRAPH_API_VERSION)?bindings.FACTSPORT_META_GRAPH_API_VERSION:'v26.0';
  const data=await jsonRequest(fetcher,'https://graph.facebook.com/'+version+'/me?fields=id',{method:'GET',headers:{Authorization:'Bearer '+metaToken,Accept:'application/json'}});
  report.facebook.identityConfirmed=data?.id===pageId;
 };
 const telegram=async()=>{
  if(typeof botToken!=='string'||!/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(botToken))return;
  const query=async(method,body)=>{const r=await jsonRequest(fetcher,'https://api.telegram.org/bot'+botToken+'/'+method,post(body));return r?.ok===true?r.result:null;};
  const me=await query('getMe',{});
  if(me?.is_bot!==true||!Number.isSafeInteger(me.id))return;
  report.telegram.botAuthenticated=true;
  await Promise.all(chats.map(async(id,i)=>{
   const chat=await query('getChat',{chat_id:id});
   if(!Number.isSafeInteger(chat?.id)||String(chat.id)!==id||!['channel','supergroup','group'].includes(chat.type))return;
   const member=await query('getChatMember',{chat_id:id,user_id:me.id});
   const same=member?.user?.id===me.id;
   const canPost=same&&(member.status==='creator'||member.status==='administrator'&&(chat.type!=='channel'||safe(member.can_post_messages)));
   report.telegram.channels[i]={key:i===0?'tg_public_1':'tg_public_2',identityConfirmed:true,postingPermissionConfirmed:!!canPost};
  }));
 };
 // No provider response, account name, identifier, token, or error text leaves this function.
 await Promise.all([buffer(),facebook(),telegram()]);
 return report;
}
