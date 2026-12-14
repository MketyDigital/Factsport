// Use canonical daily planner and exact saved delivery IDs. No fabricated copy,
// arbitrary destination, generic queue drain, AI generation or automatic retry.
const BASE='https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/social/events/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function run({mode,type,deliveryId,confirmation,processToken,dispatchToken},fetcher=fetch){
 if(!['preview','prepare','deliver'].includes(mode)||!['daily_fixtures','daily_results'].includes(type))throw Error('invalid_daily_command');
 if(mode==='prepare'&&confirmation!=='PREPARE-TODAY-MEDIA'||mode==='deliver'&&(confirmation!=='SEND-ONE-STAGING-POST'||!UUID.test(deliveryId||'')))throw Error('explicit_confirmation_required');
 if(mode!=='deliver'&&deliveryId)throw Error('unexpected_delivery_id');
 const token=mode==='deliver'?dispatchToken:processToken;
 if(typeof token!=='string'||token.length<32||token.length>4096)throw Error('credential_unavailable');
 const response=await fetcher(BASE+(mode==='deliver'?'dispatch':'process'),{method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(mode==='deliver'?{deliveryId,dailyType:type}:{dailyType:type,mode}),signal:AbortSignal.timeout(mode==='deliver'?90000:30000)});
 if(response.status!==200)throw Error('daily_operation_not_confirmed');
 const result=await response.json();
 if(mode==='deliver'){
  if(result?.status!=='completed'||result.outcome!=='succeeded'||result.providerReceiptPresent!==true||result.eventType!==type||!['fb1','tg_public_1','tg_public_2'].includes(result.channelKey))throw Error('provider_receipt_not_confirmed_do_not_replay');
 }else if(mode==='preview'){
  if(result?.status!=='preview'||result.type!==type||!Array.isArray(result.deliveries))throw Error('no_eligible_daily_preview');
 }else if(result?.status!=='queued'||!Number.isInteger(result.deliveries)||result.deliveries<1)throw Error('daily_queue_not_confirmed_check_monitor');
 return result;
}
if(require.main===module)run({mode:process.env.DAILY_MODE,type:process.env.DAILY_TYPE,deliveryId:process.env.DAILY_DELIVERY_ID,confirmation:process.env.CANARY_CONFIRMATION,processToken:process.env.FACTSPORT_MEDIA_AUTOMATION_TOKEN,dispatchToken:process.env.FACTSPORT_SOCIAL_DISPATCH_TOKEN}).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error('STOP: daily acceptance not confirmed; inspect saved policy and delivery monitor. Never replay an ambiguous send.');process.exitCode=1;});
module.exports={run};
