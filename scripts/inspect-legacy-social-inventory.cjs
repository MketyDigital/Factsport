// Owner-authorized legacy inventory only. Never persist or print the source
// config, identifiers, tokens, webhook URLs, or private Telegram data.
const channels=[
 ['buf_x1','buffer_x1_id','buffer_token'],
 ['buf_x2','buffer_x2_id','buffer_token'],
 ['buf_fb1','buffer_fb1_id','buffer_token'],
 ['buf_fb2','buffer_fb2_id','buffer_token'],
 ['fb1','fb1_id','fb1_token'],
 ['fb2','fb2_id','fb2_token'],
 ['make1','make_webhook_1','make_webhook_1'],
 ['make2','make_webhook_2','make_webhook_2']
];
const events=['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded','daily_preview','daily_summary'];
const present=v=>typeof v==='string'&&v.trim().length>0;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function inventory(rows){
 if(!Array.isArray(rows)||rows.length!==1||!object(rows[0]?.social_config))throw Error('Expected exactly one legacy settings object');
 const cfg=rows[0].social_config;
 const c=object(cfg.credentials)?cfg.credentials:{};
 const destinations=Object.fromEntries(channels.map(([channel,account,credential])=>[channel,{
  accountPresent:present(c[account])||(channel==='buf_x1'&&present(c.buffer_x_id)),
  credentialPresent:present(c[credential])
 }]));
 const tg=Array.isArray(c.tg_general_channels)?c.tg_general_channels:[];
 const allowed=[...channels.map(x=>x[0]),'tg_general'];
 const savedPublicEventRoutes=Object.fromEntries(events.map(event=>{
  const rules=object(cfg.events?.[event])?cfg.events[event]:{};
  return [event,Object.fromEntries(allowed.filter(k=>typeof rules[k]==='boolean').map(k=>[k,rules[k]]))];
 }));
 return {sourceRows:1,destinations,telegram:{
  credentialPresent:present(c.telegram_bot_token),
  publicChannelCount:tg.length,
  previewPreferenceCount:tg.filter(ch=>object(ch)&&ch.wants_preview!==false).length,
  summaryPreferenceCount:tg.filter(ch=>object(ch)&&ch.wants_summary!==false).length
 },savedPublicEventRoutes};
}
async function readLegacyRows(env,fetcher=fetch){
 const u=new URL(env.NEXT_PUBLIC_SUPABASE_URL||'');
 if(u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw Error('Unexpected legacy Supabase origin');
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!present(key)||key.length>8192||/[\r\n]/.test(key))throw Error('Legacy credential missing or invalid');
 const endpoint=new URL('/rest/v1/site_settings',u);
 endpoint.searchParams.set('select','social_config');
 endpoint.searchParams.set('id','eq.1');
 endpoint.searchParams.set('limit','2');
 const response=await fetcher(endpoint,{method:'GET',headers:{apikey:key,Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(response.status!==200||!response.body)throw Error('Legacy inventory request not accepted');
 const reader=response.body.getReader();const chunks=[];let length=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>262144)throw Error('Legacy configuration exceeds inspection bound');chunks.push(Buffer.from(value));}
 }finally{await reader.cancel().catch(()=>{});}
 const rows=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 inventory(rows); // Validate the exact expected source shape before use.
 return rows;
}
async function load(env,fetcher=fetch){return inventory(await readLegacyRows(env,fetcher));}
if(require.main===module)load(process.env).then(report=>console.log(JSON.stringify(report,null,2))).catch(()=>{console.error('STOP: Legacy inventory could not be verified; private response details withheld.');process.exitCode=1;});
module.exports={inventory,load,readLegacyRows};
