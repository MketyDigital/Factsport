// One explicit staging publication; reuse the production-style claim/deliver/result
// contract. No credentials, content or destination IDs are printed. Never retry.
const BASE='https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/social/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowed=(p,k)=>(p==='meta'&&k==='fb1')||(p==='telegram'&&['tg_public_1','tg_public_2'].includes(k));
async function run({publicationId,token,confirmation},fetcher=fetch){
 if(!UUID.test(publicationId||'')||typeof token!=='string'||token.length<32||token.length>4096||confirmation!=='SEND-ONE-STAGING-POST')throw Error('Explicit canary confirmation and credential required');
 async function post(path,body){
  const r=await fetcher(BASE+path,{method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  if(r.status!==200)throw Error('Canary '+path+' HTTP '+r.status+'; do not replay blindly');
  const result=await r.json();if(!result||typeof result!=='object')throw Error('Invalid canary receipt');return result;
 }
 const probe=await post('claim',{probe:true});
 if(probe.status!=='probe'||probe.identityOk!==true||probe.runtimeEnabled!==true||probe.canaryOnly!==true)throw Error('Explicit canary mode not confirmed');
 const claim=await post('claim',{publicationId});
 if(claim.claimed!==1||!Array.isArray(claim.jobs)||claim.jobs.length!==1)throw Error('No single eligible due canary publication claimed');
 const job=claim.jobs[0];
 if(job.publicationId!==publicationId||!UUID.test(job.outboxId||'')||!UUID.test(job.workerId||'')||job.attemptNumber!==1||!allowed(job.provider,job.channelKey))throw Error('Canary claim identity not confirmed; inspect queue, no provider request made');
 const identity={outboxId:job.outboxId,publicationId,workerId:job.workerId,attemptNumber:1};
 const delivery=await post('deliver',identity);
 const outcomes=['succeeded','retryable_failure','permanent_failure','unknown_result'];
 if(!outcomes.includes(delivery.outcome)||delivery.outcome==='succeeded'&&(typeof delivery.providerPostId!=='string'||!delivery.providerPostId))throw Error('Provider receipt not confirmed; inspect before any replay');
 const fields=['providerRequestId','providerPostId','providerPostUrl','errorCode','errorMessage','responseSummary'];
 const payload={...identity,outcome:delivery.outcome};
 for(const field of fields)if(delivery[field]!==undefined)payload[field]=delivery[field];
 const receipt=await post('result',payload);
 if(receipt.success!==true||!['completed','retry','dead_letter'].includes(receipt.status))throw Error('Canary receipt not recorded; inspect before any replay');
 return {slot:job.channelKey,outcome:delivery.outcome,status:receipt.status,providerReceiptPresent:typeof delivery.providerPostId==='string'&&!!delivery.providerPostId,imageCount:Array.isArray(job.media)?job.media.length:0};
}
if(require.main===module)run({publicationId:process.env.CANARY_PUBLICATION_ID,token:process.env.FACTSPORT_SOCIAL_DISPATCH_TOKEN,confirmation:process.env.CANARY_CONFIRMATION}).then(result=>{
 console.log(JSON.stringify(result));
 if(result.status!=='completed'||result.outcome!=='succeeded')process.exitCode=1;
}).catch(()=>{console.error('STOP: Single canary was not confirmed. Inspect the protected publication monitor; never replay an ambiguous provider result.');process.exitCode=1;});
module.exports={run};
