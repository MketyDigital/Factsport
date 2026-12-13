// Read-only staging scheduler verification; no generation and no provider requests.
const BASE='https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/editorial-ai/generate';
async function verify({token,enabled},fetcher=fetch){
 if(typeof enabled!=='boolean')throw Error('Invalid expected scheduler state');
 if(!/^[a-f0-9]{64}$/.test(token||''))throw Error('Independent scheduler credential unavailable');
 const results=[];
 for(const task of ['editorial-preview','match-analysis','results-roundup']){
  const response=await fetcher(BASE,{method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({task,dryRun:true,receiptOnly:true}),signal:AbortSignal.timeout(25000)});
  if(response.status!==200)throw Error('Scheduler receipt HTTP '+response.status);
  const receipt=await response.json();
  if(receipt.ok!==true||receipt.task!==task||receipt.receiptOnly!==true||receipt.schedulerCredential!==true||receipt.schedulerExecutionEnabled!==enabled||!Array.isArray(receipt.receipts))throw Error('Independent scheduler gate not confirmed');
  const unresolved=receipt.receipts.filter(row=>['needs_reconciliation','generating'].includes(row.status)).length;
  if(enabled&&unresolved)throw Error('Recent generation requires reconciliation before scheduler activation');
  results.push({task,executionEnabled:enabled,recentReceiptCount:receipt.receipts.length,unresolved});
 }
 return results;
}
if(require.main===module){
 const enabled=process.env.FACTSPORT_STAGING_EDITORIAL_SCHEDULER==='true',token=process.env.FACTSPORT_EDITORIAL_SCHEDULER_TOKEN;
 if(!enabled&&!token)console.log('Independent scheduler credential absent; execution remains disabled.');
 else verify({token,enabled}).then(receipts=>console.log(JSON.stringify({schedulerReceiptConfirmed:true,receipts}))).catch(()=>{console.error('STOP: independent editorial scheduler receipt not confirmed. Keep Azure workflow disabled.');process.exitCode=1;});
}
module.exports={verify};
