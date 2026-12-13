// Read-only provider identity checks using the reviewed legacy source.
// Never print credentials, account identifiers, names, URLs or response bodies.
const {readLegacyRows}=require('./inspect-legacy-social-inventory.cjs');
const {resolveLegacyTelegram}=require('./resolve-legacy-telegram.cjs');
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
const validToken=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{32,4096}$/.test(v);
async function json(url,init,fetcher){
 const response=await fetcher(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(response.status!==200||!response.body)throw Error('provider_read_failed');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144)throw Error('provider_read_bound');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function inspect(rows,fetcher=fetch){
 if(rows?.length!==1)throw Error('invalid_source');
 const c=rows[0]?.social_config?.credentials;
 if(!c)throw Error('invalid_source');
 const result={source:'reviewed_legacy_credentials',buffer:{verified:false},meta:{verified:false},telegram:{verified:false},crossProviderFacebookOverlap:null,make:{webhookInvoked:false},providerMessagesSent:0};
 let bufferFacebookId=null,metaId=null;
 try{
  const ids=[c.buffer_x1_id||c.buffer_x_id,c.buffer_x2_id,c.buffer_fb1_id];
  if(!validToken(c.buffer_token)||ids.some(x=>!validId(x))||new Set(ids).size!==3)throw Error('invalid_buffer_configuration');
  async function query(query){
   const body=await json('https://api.buffer.com',{method:'POST',headers:{Authorization:'Bearer '+c.buffer_token,'Content-Type':'application/json'},body:JSON.stringify({query})},fetcher);
   if(!body?.data||body.errors?.length)throw Error('buffer_query_failed');return body.data;
  }
  const orgs=(await query('query FactsportOrganizations { account { organizations { id } } }')).account?.organizations;
  if(!Array.isArray(orgs)||orgs.length<1||orgs.length>10||orgs.some(o=>!validId(o?.id))||new Set(orgs.map(o=>o.id)).size!==orgs.length)throw Error('invalid_buffer_organizations');
  const channels=[];
  for(const o of orgs){
   const data=await query('query FactsportChannels { channels(input:{organizationId:'+JSON.stringify(o.id)+'}) { id service serviceId isDisconnected isLocked isQueuePaused } }');
   if(!Array.isArray(data.channels)||data.channels.length>200)throw Error('invalid_buffer_channels');
   channels.push(...data.channels.map(ch=>({...ch,organizationId:o.id})));
  }
  const matches=ids.map(id=>channels.filter(ch=>ch.id===id));
  const confirmed=matches.every(x=>x.length===1);
  const selected=confirmed?matches.map(x=>x[0]):[];
  const serviceMatches=confirmed&&selected.slice(0,2).every(ch=>['twitter','x'].includes(String(ch.service).toLowerCase()))&&String(selected[2].service).toLowerCase()==='facebook';
  const distinctAccounts=confirmed&&selected.every(ch=>typeof ch.serviceId==='string'&&ch.serviceId.length>0)&&new Set(selected.map(ch=>String(ch.service).toLowerCase()+':'+ch.serviceId)).size===3;
  const connected=confirmed&&selected.every(ch=>ch.isDisconnected===false&&ch.isLocked===false);
  const queueUnpaused=confirmed&&selected.every(ch=>ch.isQueuePaused===false);
  const singleOrganization=confirmed&&new Set(selected.map(ch=>ch.organizationId)).size===1;
  const flag=v=>typeof v==='boolean'?v:null;
  const slots=matches.map((rows,i)=>{
   const ch=rows.length===1?rows[0]:null;
   return {slot:['buf_x1','buf_x2','buf_fb1'][i],identityConfirmed:!!ch,disconnected:flag(ch?.isDisconnected),locked:flag(ch?.isLocked),queuePaused:flag(ch?.isQueuePaused)};
  });
  result.buffer={verified:confirmed&&serviceMatches&&distinctAccounts&&connected&&queueUnpaused&&singleOrganization,matchedChannels:matches.filter(x=>x.length===1).length,serviceMatches,distinctAccounts,connected,queueUnpaused,singleOrganization,slots};
  if(serviceMatches)bufferFacebookId=selected[2].serviceId;
 }catch{result.buffer={verified:false,errorCode:'buffer_identity_unconfirmed'};}
 try{
  const id=String(c.fb1_id||'');
  if(!/^\d{5,30}$/.test(id)||!validToken(c.fb1_token))throw Error('invalid_meta_configuration');
  const me=await json('https://graph.facebook.com/v26.0/me?fields=id',{method:'GET',headers:{Authorization:'Bearer '+c.fb1_token}},fetcher);
  const identityMatches=String(me?.id||'')===id;
  result.meta={verified:identityMatches,pageIdentityMatches:identityMatches,publishingPermissionVerified:false};
  if(identityMatches)metaId=id;
 }catch{result.meta={verified:false,errorCode:'meta_identity_unconfirmed'};}
 if(bufferFacebookId!==null&&metaId!==null)result.crossProviderFacebookOverlap=bufferFacebookId===metaId;
 try{
  const resolved=await resolveLegacyTelegram(rows,fetcher);
  const creds=resolved.rows[0].social_config.credentials;
  const token=creds.telegram_bot_token;
  async function call(method,body){return json('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},fetcher);}
  const me=await call('getMe',{});
  if(me?.ok!==true||me.result?.is_bot!==true||!Number.isSafeInteger(me.result?.id))throw Error('telegram_bot_unconfirmed');
  const slots=[];
  for(let i=0;i<creds.tg_general_channels.length;i++){
   const ch=creds.tg_general_channels[i];
   const member=await call('getChatMember',{chat_id:ch.chatId,user_id:me.result.id});
   const m=member?.result;
   const canPost=member?.ok===true&&m?.user?.id===me.result.id&&(m.status==='creator'||(m.status==='administrator'&&m.can_post_messages===true));
   slots.push({slot:i+1,preview:ch.wants_preview!==false,summary:ch.wants_summary!==false,postingAdminConfirmed:canPost});
  }
  result.telegram={verified:slots.length===2&&slots.every(s=>s.postingAdminConfirmed),publicChannelsVerified:resolved.receipt.publicChannelsVerified,noKnownPrivateOverlap:resolved.receipt.noKnownPrivateOverlap,slots};
 }catch{result.telegram={verified:false,errorCode:'telegram_permissions_unconfirmed'};}
 return result;
}
if(require.main===module)readLegacyRows(process.env).then(rows=>inspect(rows)).then(result=>{
 console.log(JSON.stringify(result,null,2));
 if(!result.buffer.verified||!result.meta.verified||!result.telegram.verified||result.crossProviderFacebookOverlap===null)process.exitCode=1;
}).catch(()=>{console.error('STOP: Provider identity receipt unavailable; private details withheld.');process.exitCode=1;});
module.exports={inspect};
