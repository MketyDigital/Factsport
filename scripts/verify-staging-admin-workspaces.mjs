const origin=process.env.FACTSPORT_STAGING_BASE;
const token=process.env.AI_AUTOMATION_TOKEN;
const stagingToken=process.env.FACTSPORT_STAGING_TOKEN;
if(origin!=='https://factsport-v2-staging.dry-glitter-7e16.workers.dev'||!token||token.length<32||!stagingToken||stagingToken.length<32)throw Error('Unexpected staging target');
const url=origin+'/api/internal/editorial-ai/workspace';
const anonymous=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
if(anonymous.status!==404)throw Error('Workspace receipt anonymous deny failed');
const stagingHeaders={'x-factsport-staging-token':stagingToken};
const stagingOnly=await fetch(url,{redirect:'error',headers:stagingHeaders,signal:AbortSignal.timeout(15000)});
if(stagingOnly.status!==404)throw Error('Workspace receipt bearer deny failed');
const bearerOnly=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
if(bearerOnly.status!==404)throw Error('Workspace receipt staging gate deny failed');
const res=await fetch(url,{redirect:'error',headers:{...stagingHeaders,Authorization:'Bearer '+token},signal:AbortSignal.timeout(45000)});
if(![200,503].includes(res.status))throw Error('Workspace receipt HTTP '+res.status);
let data;
try{data=await res.json();}catch{throw Error('Workspace receipt non-JSON response');}
// Both unauthenticated requests and the CI staging credential alone must
// remain unable to read private articles.
const listUrl=origin+'/api/admin/news';
const listAnonymous=await fetch(listUrl,{redirect:'error',signal:AbortSignal.timeout(15000)});
if(![401,403,404].includes(listAnonymous.status))throw Error('Newsroom list anonymous deny failed');
const listStagingOnly=await fetch(listUrl,{redirect:'error',headers:stagingHeaders,signal:AbortSignal.timeout(15000)});
if(![401,403,404].includes(listStagingOnly.status))throw Error('Newsroom list session deny failed');
const names=['newsroom','social','settings','ai_keys'];
if(!Array.isArray(data.receipts)||data.receipts.length!==names.length)throw Error('Invalid workspace receipt');
for(const name of names){
 const row=data.receipts.find(r=>r.workspace===name);
 if(!row||typeof row.ok!=='boolean')throw Error('Missing workspace result');
 const code=typeof row.code==='string'&&/^(?:[A-Z0-9]{5}|[a-z_]{1,64})$/.test(row.code)?row.code:undefined;
 console.log(JSON.stringify({workspace:name,ok:row.ok,code,legacyRoleTransport:['array','text','other'].includes(row.legacyRoleTransport)?row.legacyRoleTransport:undefined}));
}
if(!res.ok||data.ok!==true||data.receipts.some(r=>r.ok!==true))throw Error('One or more admin workspace queries failed');
