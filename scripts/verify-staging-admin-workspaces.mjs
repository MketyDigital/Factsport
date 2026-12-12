const origin=process.env.FACTSPORT_STAGING_BASE;
const token=process.env.AI_AUTOMATION_TOKEN;
if(origin!=='https://factsport-v2-staging.dry-glitter-7e16.workers.dev'||!token||token.length<32)throw Error('Unexpected staging target');
const url=origin+'/api/internal/editorial-ai/workspace';
const anonymous=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
if(anonymous.status!==404)throw Error('Workspace receipt anonymous deny failed');
const res=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(45000)});
const data=await res.json();
const names=['newsroom','social','settings','ai_keys'];
if(!Array.isArray(data.receipts)||data.receipts.length!==names.length)throw Error('Invalid workspace receipt');
for(const name of names){
 const row=data.receipts.find(r=>r.workspace===name);
 if(!row||typeof row.ok!=='boolean')throw Error('Missing workspace result');
 const code=typeof row.code==='string'&&/^(?:[A-Z0-9]{5}|binding_missing|workspace_read_failed)$/.test(row.code)?row.code:undefined;
 console.log(JSON.stringify({workspace:name,ok:row.ok,code}));
}
if(!res.ok||data.ok!==true||data.receipts.some(r=>r.ok!==true))throw Error('One or more admin workspace queries failed');
