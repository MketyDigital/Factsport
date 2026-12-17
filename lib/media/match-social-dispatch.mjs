import {bufferXArtworkFallback} from './direct-social-provider-policy.mjs';
// PostgreSQL-only match delivery state machine. No Cloudflare Durable Objects.
const MAX_ATTEMPTS=6, LEASE_SECONDS=300, MAX_EVENT_AGE_MS=20*60*1000;
const PROVIDERS=new Set(['meta','telegram','buffer','make']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const parse=v=>typeof v==='string'?JSON.parse(v):v;
const asText=(v,n)=>typeof v==='string'&&v.trim()?v.trim().slice(0,n):null;
const code=v=>typeof v==='string'&&/^[a-zA-Z0-9_.-]{1,100}$/.test(v)?v:null;
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href.slice(0,2000):null}catch{return null}};
const age=(r,now)=>now-new Date(r.detected_at).valueOf();
const stale=(r,now)=>!Number.isFinite(age(r,now))||age(r,now)<-60000||age(r,now)>MAX_EVENT_AGE_MS||(['daily_fixtures','daily_results'].includes(r.event_type)&&r.event_key!==new Date(now+3600000).toISOString().slice(0,10));
// Only normalized transport metadata, never arbitrary provider payloads.
export function matchReceiptSummary(provider,input){
 const summary={provider};
 const s=input?.responseSummary;
 if(provider==='telegram'&&s&&typeof s==='object'){
  for(const key of ['destinationCount','expectedDestinationCount']){
   if(Number.isSafeInteger(s[key])&&s[key]>=0&&s[key]<=5)summary[key]=s[key];
  }
 }
 if(provider==='buffer'&&s&&typeof s==='object'){
  if(typeof s.artworkAttached==='boolean')summary.artworkAttached=s.artworkAttached;
  if(['buffer_organization_missing','buffer_image_not_ready','buffer_image_upload_unconfirmed','artwork_render_failed'].includes(s.artworkFallback))summary.artworkFallback=s.artworkFallback;
 }
 const transportCode=code(input?.errorCode);
 if(transportCode)summary.transportCode=transportCode;
 return summary;
}
const delay=n=>Math.min(300,30*2**Math.max(0,n-1));

async function assertIdentity(tx){
 const rows=await tx`SELECT current_database() AS database,current_user AS role`;
 if(rows[0]?.database!=='factsport_v2'||!['factsport_v2_social_dispatcher','factsport_v2_social_dispatcher_app'].includes(rows[0]?.role))throw Error('invalid_match_dispatch_identity');
}
async function gate(tx){
 const r=await tx`SELECT c.capture_enabled,c.dispatch_enabled,s.is_enabled,s.images_enabled
  FROM public.media_social_capture_control c JOIN public.media_social_automation_settings s USING(singleton_id)
  WHERE c.singleton_id=1`;
 return r[0]||{};
}
const enabled=g=>g.capture_enabled===true&&g.dispatch_enabled===true&&g.is_enabled===true;
const canaryEnabled=g=>g.capture_enabled===false&&g.dispatch_enabled===false&&g.is_enabled===true;
const directCanary=(provider,key)=>(provider==='meta'&&key==='fb1')||(provider==='telegram'&&['tg_public_1','tg_public_2'].includes(key));
async function eventEnabled(tx,g,type,canary=false){
 if(canary?(!canaryEnabled(g)||!['daily_fixtures','daily_results'].includes(type)):!enabled(g))return false;
 if(!['daily_fixtures','daily_results'].includes(type))return true;
 // Only read the new, explicitly granted columns for a daily event. A
 // whole-row conversion would violate the dispatcher's column-level grants.
 const [policy]=await tx`SELECT daily_fixtures_enabled,daily_results_enabled FROM public.media_social_automation_settings WHERE singleton_id=1`;
 return policy?.[type+'_enabled']===true;
}

async function rollup(tx,eventId){
 await tx`SELECT id FROM public.media_social_match_events WHERE id=${eventId}::uuid FOR UPDATE`;
 await tx`UPDATE public.media_social_match_events e SET status=(
   SELECT CASE
    WHEN count(*) FILTER(WHERE status='processing')>0 THEN 'processing'
    WHEN count(*) FILTER(WHERE status IN ('pending','retry'))>0 THEN 'queued'
    WHEN count(*) FILTER(WHERE status='completed')=count(*) THEN 'completed'
    WHEN count(*) FILTER(WHERE status='completed')>0 THEN 'partial'
    WHEN count(*) FILTER(WHERE status='dead_letter')>0 THEN 'failed'
    ELSE 'cancelled' END
   FROM public.media_social_match_deliveries WHERE event_id=e.id
 ),updated_at=now() WHERE e.id=${eventId}::uuid`;
}

async function expireOne(tx,row,nowMs){
 const started=Boolean(row.provider_started_at);
 const attempt=Number(row.attempts);
 const retry=row.staging_canary!==true&&!started&&attempt<MAX_ATTEMPTS&&!stale(row,nowMs);
 const outcome=started?'unknown_result':retry?'retryable_failure':'permanent_failure';
 const reason=started?'unknown_result':retry?'lease_expired_before_handoff':'expired_or_max_attempts';
 await tx`UPDATE public.media_social_match_delivery_attempts SET outcome=${outcome},error_code=${reason},finished_at=now()
  WHERE delivery_id=${row.id}::uuid AND attempt_number=${attempt} AND outcome='started'`;
 await tx`UPDATE public.media_social_match_deliveries SET status=${retry?'retry':'dead_letter'},lease_owner=NULL,lease_expires_at=NULL,
  available_at=now()+make_interval(secs=>${delay(attempt)}),last_error_code=${reason},updated_at=now()
  WHERE id=${row.id}::uuid`;
 await rollup(tx,row.event_id);
 return {status:retry?'retry':'dead_letter',reason};
}

// Claims at most one due delivery per invocation, preserving order per match/channel.
/** @param {any} sql @param {{workerId?:string,readyProviders?:string[],imageProviders?:string[],nowMs?:number,canaryDeliveryId?:string|null,canaryDailyType?:string|null}} options */
export async function claimNextMatchDelivery(sql,{workerId,readyProviders=[],imageProviders=[],nowMs=Date.now(),canaryDeliveryId=null,canaryDailyType=null}={}){
 if(!UUID.test(workerId||'')||!Number.isFinite(nowMs)||(canaryDeliveryId!==null&&(!UUID.test(canaryDeliveryId)||!['daily_fixtures','daily_results'].includes(canaryDailyType))))throw Error('invalid_match_dispatch_claim');
 return sql.begin(async tx=>{
  await assertIdentity(tx);
  const g=await gate(tx);
  const canary=canaryDeliveryId!==null;
  if(canary?!canaryEnabled(g):!enabled(g))return {status:'disabled'};
  const expired=canary?[]:await tx`SELECT d.id::text,d.event_id::text,d.attempts,e.detected_at,e.event_type,e.event_key,a.provider_started_at,a.provider_response->>'stagingCanary'='true' AS staging_canary
   FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id
   JOIN public.media_social_match_delivery_attempts a ON a.delivery_id=d.id AND a.attempt_number=d.attempts
   WHERE d.status='processing' AND d.lease_expires_at<=now()
   ORDER BY d.lease_expires_at LIMIT 1 FOR UPDATE OF d,a SKIP LOCKED`;
  if(expired.length)return expireOne(tx,expired[0],nowMs);
  const rows=await tx`SELECT d.id::text,d.event_id::text,d.channel_id::text,d.attempts,d.idempotency_key,
   d.content_snapshot::text AS content_snapshot,e.detected_at,e.event_type,e.event_key,e.event_payload::text AS event_payload,
   c.provider,c.channel_key,c.settings::text AS settings,c.is_enabled,c.surface_scope,c.supports_media,
   EXISTS(SELECT 1 FROM public.media_social_event_routes r WHERE r.channel_id=c.id AND r.event_key=e.event_type AND r.is_enabled) AS route_enabled
   FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id
   JOIN public.media_social_channels c ON c.id=d.channel_id
   WHERE d.status IN ('pending','retry') AND d.available_at<=now()
   AND (${canaryDeliveryId}::uuid IS NULL OR (d.id=${canaryDeliveryId}::uuid AND d.attempts=0 AND e.event_type=${canaryDailyType} AND e.event_type IN ('daily_fixtures','daily_results') AND ((c.provider='meta' AND c.channel_key='fb1') OR (c.provider='telegram' AND c.channel_key IN ('tg_public_1','tg_public_2')))))
   AND NOT EXISTS(SELECT 1 FROM public.media_social_match_deliveries older
     JOIN public.media_social_match_events oe ON oe.id=older.event_id
     WHERE older.channel_id=d.channel_id AND oe.match_id IS NOT DISTINCT FROM e.match_id AND older.status IN ('pending','retry','processing')
       AND (oe.detected_at,oe.id)<(e.detected_at,e.id))
   ORDER BY e.detected_at,e.id,d.id LIMIT 1 FOR UPDATE OF d SKIP LOCKED`;
  const r=rows[0];
  if(!r)return {status:'empty'};
  const snap=parse(r.content_snapshot),event=parse(r.event_payload);
  const skip=async(reason)=>{
   await tx`UPDATE public.media_social_match_deliveries SET status='skipped',last_error_code=${reason},updated_at=now() WHERE id=${r.id}::uuid`;
   await rollup(tx,r.event_id);return {status:'skipped',reason};
  };
  if(stale(r,nowMs)||Number(r.attempts)>=MAX_ATTEMPTS)return skip('stale_or_max_attempts');
  if(!(await eventEnabled(tx,g,r.event_type,canary))||r.is_enabled!==true||r.route_enabled!==true||r.surface_scope!=='public_media'||snap?.scope!=='public_media'||snap.provider!==r.provider||snap.channelKey!==r.channel_key||!PROVIDERS.has(r.provider))return skip('channel_no_longer_eligible');
  if(typeof snap.contentText!=='string'||!snap.contentText.trim()||snap.contentText.length>10000||!safeUrl(snap.linkUrl))return skip('invalid_content_snapshot');
  if(snap.artworkSpec&&(g.images_enabled!==true||r.supports_media!==true))return skip('artwork_no_longer_eligible');
  if(!readyProviders.includes(r.provider)||(snap.artworkSpec&&!imageProviders.includes(r.provider)&&!bufferXArtworkFallback({provider:r.provider,channelKey:r.channel_key,eventType:r.event_type}))){
   await tx`UPDATE public.media_social_match_deliveries SET available_at=now()+interval '30 seconds',last_error_code='provider_not_ready',updated_at=now() WHERE id=${r.id}::uuid`;
   return {status:'deferred',reason:'provider_not_ready'};
  }
  const attempt=Number(r.attempts)+1;
  await tx`UPDATE public.media_social_match_deliveries SET status='processing',attempts=${attempt},lease_owner=${workerId},
    lease_expires_at=now()+make_interval(secs=>${LEASE_SECONDS}),updated_at=now() WHERE id=${r.id}::uuid`;
  await tx`INSERT INTO public.media_social_match_delivery_attempts(delivery_id,attempt_number,outcome,provider_response) VALUES(${r.id}::uuid,${attempt},'started',${JSON.stringify(canary?{stagingCanary:true}:{})}::text::jsonb)`;
  await rollup(tx,r.event_id);
  return {status:'claimed',job:{deliveryId:r.id,eventId:r.event_id,workerId,attemptNumber:attempt,provider:r.provider,
    stagingCanary:canary,channelKey:r.channel_key,settings:parse(r.settings)||{},idempotencyKey:r.idempotency_key,
    contentText:snap.contentText,linkUrl:snap.linkUrl,artworkSpec:snap.artworkSpec||null,eventType:r.event_type,eventPayload:event}};
 });
}

async function lockAttempt(tx,job){
 const rows=await tx`SELECT d.id::text,d.event_id::text,d.lease_owner,d.lease_expires_at,d.status,d.attempts,
  a.id::text AS attempt_id,a.outcome,a.provider_started_at,a.provider_response->>'stagingCanary'='true' AS staging_canary,c.provider,c.channel_key,c.is_enabled,c.surface_scope,c.supports_media,
  c.settings::text AS settings,
  e.event_type,e.event_key,e.detected_at,d.content_snapshot::text AS content_snapshot,
  EXISTS(SELECT 1 FROM public.media_social_event_routes r WHERE r.channel_id=c.id AND r.event_key=e.event_type AND r.is_enabled) AS route_enabled
  FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id
  JOIN public.media_social_channels c ON c.id=d.channel_id
  JOIN public.media_social_match_delivery_attempts a ON a.delivery_id=d.id AND a.attempt_number=d.attempts
  WHERE d.id=${job.deliveryId}::uuid FOR UPDATE OF d,a`;
 const r=rows[0];
 if(!r||r.status!=='processing'||r.lease_owner!==job.workerId||Number(r.attempts)!==job.attemptNumber||r.outcome!=='started'||new Date(r.lease_expires_at).valueOf()<=Date.now())throw Error('match_delivery_claim_invalid');
 return r;
}

// Only this committed marker authorizes a provider network request.
export async function startMatchDelivery(sql,job){
 return sql.begin(async tx=>{
  await assertIdentity(tx);
  const r=await lockAttempt(tx,job);
  if(r.provider_started_at)throw Error('match_provider_already_started');
  const g=await gate(tx),snap=parse(r.content_snapshot),canary=r.staging_canary===true;
  if(canary!==Boolean(job.stagingCanary)||(canary&&!directCanary(r.provider,r.channel_key)))return false;
  if(!(await eventEnabled(tx,g,r.event_type,canary))||r.is_enabled!==true||r.route_enabled!==true||r.surface_scope!=='public_media'||r.provider!==job.provider||r.channel_key!==job.channelKey||JSON.stringify(parse(r.settings)||{})!==JSON.stringify(job.settings||{})||stale(r,Date.now())||
     (snap.artworkSpec&&(g.images_enabled!==true||r.supports_media!==true)))return false;
  await tx`UPDATE public.media_social_match_delivery_attempts SET provider_started_at=now() WHERE id=${r.attempt_id}::uuid AND provider_started_at IS NULL`;
  return true;
 });
}

// A successful receipt must have an actual provider ID. No blind retry after
// ambiguous network handoff, partial delivery or process interruption.
export async function recordMatchDeliveryResult(sql,job,input,{beforeHandoff=false}={}){
 return sql.begin(async tx=>{
  await assertIdentity(tx);
  const r=await lockAttempt(tx,job);
  if(beforeHandoff?Boolean(r.provider_started_at):!r.provider_started_at)throw Error('match_delivery_handoff_mismatch');
  let outcome=['succeeded','retryable_failure','permanent_failure','unknown_result'].includes(input?.outcome)?input.outcome:'unknown_result';
  const postId=asText(input?.providerPostId,2000);
  if(outcome==='succeeded'&&(!postId||beforeHandoff))outcome='unknown_result';
  const requestId=asText(input?.providerRequestId,200);
  const postUrl=safeUrl(input?.providerPostUrl);
  const errorCode=outcome==='succeeded'?null:outcome==='unknown_result'?'unknown_result':code(input?.errorCode)||outcome;
  const canary=r.staging_canary===true;
  if(canary!==Boolean(job.stagingCanary))throw Error('match_canary_mismatch');
  const summary={...matchReceiptSummary(job.provider,input),...(canary?{stagingCanary:true}:{})};
  const retry=!canary&&outcome==='retryable_failure'&&Number(r.attempts)<MAX_ATTEMPTS&&!stale(r,Date.now());
  const status=outcome==='succeeded'?'completed':retry?'retry':'dead_letter';
  await tx`UPDATE public.media_social_match_delivery_attempts SET outcome=${outcome},provider_request_id=${requestId},
    provider_post_id=${postId},provider_response=${JSON.stringify(summary)}::text::jsonb,error_code=${errorCode},finished_at=now() WHERE id=${r.attempt_id}::uuid`;
  await tx`UPDATE public.media_social_match_deliveries SET status=${status},lease_owner=NULL,lease_expires_at=NULL,
    provider_request_id=${requestId},provider_post_id=${postId},provider_post_url=${postUrl},
    last_error_code=${errorCode},available_at=now()+make_interval(secs=>${retry?delay(Number(r.attempts)):0}),updated_at=now()
    WHERE id=${r.id}::uuid`;
  await rollup(tx,r.event_id);
  return {status,outcome};
 });
}
