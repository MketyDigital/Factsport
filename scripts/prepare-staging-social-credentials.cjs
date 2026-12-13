// Staging-only credential preparation. No provider call, account enablement,
// or readiness flag is performed here.
const fs=require('node:fs');
const rules={
 FACTSPORT_STAGING_META_PAGE_1_ACCESS_TOKEN:['FACTSPORT_META_PAGE_1_ACCESS_TOKEN',v=>/^[A-Za-z0-9._~-]{40,4096}$/.test(v)],
 FACTSPORT_STAGING_META_PAGE_2_ACCESS_TOKEN:['FACTSPORT_META_PAGE_2_ACCESS_TOKEN',v=>/^[A-Za-z0-9._~-]{40,4096}$/.test(v)],
 FACTSPORT_STAGING_TELEGRAM_BOT_TOKEN:['FACTSPORT_TELEGRAM_BOT_TOKEN',v=>/^\d{5,15}:[A-Za-z0-9_-]{20,200}$/.test(v)],
 FACTSPORT_STAGING_BUFFER_API_KEY:['FACTSPORT_BUFFER_API_KEY',v=>/^[A-Za-z0-9._~-]{32,4096}$/.test(v)],
 FACTSPORT_STAGING_BUFFER_ORGANIZATION_ID:['FACTSPORT_BUFFER_ORGANIZATION_ID',v=>/^[A-Za-z0-9_-]{1,200}$/.test(v)],
 FACTSPORT_STAGING_SOCIAL_ADAPTER_URL:['FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL',v=>{
  try{const u=new URL(v);return v.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash;}catch{return false;}
 }],
 FACTSPORT_STAGING_SOCIAL_ADAPTER_TOKEN:['FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN',v=>/^[A-Za-z0-9._~-]{32,4096}$/.test(v)]
};
function prepare(base,env){
 if(!base||typeof base!=='object'||Array.isArray(base))throw Error('Invalid base secrets object');
 const extra={};
 for(const [key,[target,valid]] of Object.entries(rules)){
  const value=env[key];
  if(value===undefined||value==='')continue;
  if(typeof value!=='string'||!valid(value))throw Error('Invalid staging credential format: '+key);
  extra[target]=value;
 }
 if(Boolean(extra.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL)!==Boolean(extra.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN))throw Error('Staging adapter URL and token must be supplied together');
 if(extra.FACTSPORT_BUFFER_ORGANIZATION_ID&&!extra.FACTSPORT_BUFFER_API_KEY)throw Error('Staging Buffer organization requires API key');
 if(extra.FACTSPORT_BUFFER_API_KEY)extra.FACTSPORT_BUFFER_TRANSPORT='direct';
 for(const key of Object.keys(extra))if(Object.hasOwn(base,key)&&base[key]!==extra[key])throw Error('Conflicting staging binding: '+key);
 return {...base,...extra};
}
if(require.main===module){
 try{
  const [, ,input,output]=process.argv;
  if(!input||!output||input===output)throw Error('Separate input and output paths required');
  const result=prepare(JSON.parse(fs.readFileSync(input,'utf8')),process.env);
  fs.writeFileSync(output,JSON.stringify(result),{mode:0o600,flag:'wx'});
  console.log('Staging provider credentials prepared; no readiness or execution flags enabled.');
 }catch(e){console.error(e instanceof Error&&/^(Invalid staging credential format|Staging adapter URL|Staging Buffer organization|Conflicting staging binding)/.test(e.message)?e.message:'Staging credential preparation failed; private details withheld');process.exitCode=1;}
}
module.exports={prepare};
