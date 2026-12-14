// One-run owner controller. Uses the reviewed daily fixtures planner and the
// existing V2 dispatch endpoint; never creates news, credentials or fake receipts.
import postgres from 'postgres';
import {dailyWindow,watDay,planDailySocial} from '../lib/media/daily-social.mjs';
import {telegramRoutingConflict} from '../lib/media/telegram-destination-policy.mjs';
import {persistMatchSocialPlanInTransaction} from '../lib/media/persist-match-social-plan.mjs';
type Env={FACTSPORT_HYPERDRIVE:{connectionString:string};FACTSPORT_RELEASE_TOKEN?:string;FACTSPORT_ACCEPTANCE_RUN?:string};
const reply=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const slots=['fb1','tg_public_1'];
export default {async fetch(req:Request,env:Env){
 const expected=env.FACTSPORT_RELEASE_TOKEN||'',provided=req.headers.get('authorization')||'';
 if(req.method!=='POST'||new URL(req.url).pathname!=='/__internal/daily-acceptance'||!(/^[a-f0-9]{64}$/.test(expected))||!/^Bearer [a-f0-9]{64}$/.test(provided))return reply({ok:false},404);
 const enc=new TextEncoder(),[a,b]=await Promise.all([expected,provided.slice(7)].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
 let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];if(diff)return reply({ok:false},404);
 const run=env.FACTSPORT_ACCEPTANCE_RUN||'';
 if(!/^\d+-\d+$/.test(run))return reply({ok:false},404);
 let command:string;try{const raw=await req.text();if(raw.length>32||!['prepare','cleanup'].includes(raw))throw Error();command=raw;}catch{return reply({ok:false},400);}
 const sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:false,connect_timeout:10,idle_timeout:5});
 try{return await sql.begin(async tx=>{
  const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='mketydbadmin' AS ok`;
  if(identity?.ok!==true)throw Error('identity');
  const [control]=await tx`SELECT capture_enabled,dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1 FOR UPDATE`;
  if(control?.capture_enabled!==false||control?.dispatch_enabled!==false)return reply({ok:false,error:'database_gates_not_closed'},409);
  const [lock]=await tx`SELECT pg_try_advisory_xact_lock(254,1) AS acquired`;
  if(!lock?.acquired)return reply({ok:false,error:'daily_planner_busy'},409);
  if(command==='cleanup'){
   const events=await tx`SELECT id::text,policy_snapshot FROM public.media_social_match_events WHERE policy_snapshot->>'ownerAcceptanceRun'=${run} FOR UPDATE`;
   if(events.length===0)return reply({ok:true,action:'cleanup',prepared:false});
   if(events.length!==1)throw Error('ambiguous_event');
   const e=events[0],p=e.policy_snapshot;
   const rows=await tx`SELECT d.id::text,d.status,d.attempts,c.channel_key FROM public.media_social_match_deliveries d JOIN public.media_social_channels c ON c.id=d.channel_id WHERE event_id=${e.id}::uuid FOR UPDATE OF d`;
   if(rows.length!==2||rows.some(r=>!slots.includes(r.channel_key)))throw Error('unexpected_delivery');
   // Cancel only our never-attempted rows. Preserve all receipts and unknown outcomes.
   await tx`UPDATE public.media_social_match_deliveries SET status='cancelled',last_error_code='owner_acceptance_not_sent',updated_at=now() WHERE event_id=${e.id}::uuid AND status='pending' AND attempts=0`;
   if(p.originalFacebookRoute===false){
    const [route]=await tx`SELECT r.is_enabled,r.updated_at::text AS stamp FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE r.event_key='daily_fixtures' AND c.channel_key='fb1' FOR UPDATE OF r`;
    if(route?.is_enabled===true&&route.stamp===p.temporaryFacebookRouteStamp)await tx`UPDATE public.media_social_event_routes r SET is_enabled=false,updated_at=now() FROM public.media_social_channels c WHERE c.id=r.channel_id AND c.channel_key='fb1' AND r.event_key='daily_fixtures'`;
    else if(route?.is_enabled!==false)throw Error('route_changed');
   }
   await tx`UPDATE public.media_social_match_events e SET status=(SELECT CASE WHEN count(*) FILTER(WHERE status='processing')>0 THEN 'processing' WHEN count(*) FILTER(WHERE status='completed')=count(*) THEN 'completed' WHEN count(*) FILTER(WHERE status='completed')>0 THEN 'partial' WHEN count(*) FILTER(WHERE status='dead_letter')>0 THEN 'failed' ELSE 'cancelled' END FROM public.media_social_match_deliveries WHERE event_id=e.id),updated_at=now() WHERE id=${e.id}::uuid`;
   return reply({ok:true,action:'cleanup',prepared:true,routeRestored:true,deliveries:rows.map(r=>({slot:r.channel_key,status:r.status==='pending'&&Number(r.attempts)===0?'cancelled':r.status,attempts:r.attempts}))});
  }
  const now=Date.now(),day=watDay(now),window=dailyWindow(day);
  const [existing]=await tx`SELECT id FROM public.media_social_match_events WHERE dedupe_key=${'daily_fixtures:'+day}`;
  if(existing)return reply({ok:false,error:'today_fixtures_already_reserved_no_replay'},409);
  const [settings]=await tx`SELECT * FROM public.media_social_automation_settings WHERE singleton_id=1`;
  if(settings?.is_enabled!==true||settings.images_enabled!==true||settings.daily_fixtures_enabled!==true)throw Error('policy');
  const [older]=await tx`SELECT count(*)::int AS count FROM public.media_social_match_deliveries d JOIN public.media_social_channels c ON c.id=d.channel_id JOIN public.media_social_match_events e ON e.id=d.event_id WHERE c.channel_key IN ('fb1','tg_public_1') AND e.match_id IS NULL AND d.status IN ('pending','retry','processing')`;
  if(older?.count!==0)return reply({ok:false,error:'existing_daily_queue_requires_review'},409);
  const channels=await tx`SELECT id::text,channel_key,provider,is_enabled,supports_media,surface_scope,settings FROM public.media_social_channels WHERE surface_scope='public_media' FOR UPDATE`;
  const chosen=channels.filter(c=>slots.includes(c.channel_key));
  if(chosen.length!==2||chosen.some(c=>c.is_enabled!==true||c.supports_media!==true||c.provider!==(c.channel_key==='fb1'?'meta':'telegram')))throw Error('channel_policy');
  const routes=await tx`SELECT event_key,channel_id::text,is_enabled FROM public.media_social_event_routes WHERE event_key='daily_fixtures' FOR UPDATE`;
  const fb=chosen.find(c=>c.channel_key==='fb1')!,tg=chosen.find(c=>c.channel_key==='tg_public_1')!;
  if(!/^\d{5,30}$/.test(String(fb.settings?.page_id||''))||!Array.isArray(tg.settings?.chat_ids)||tg.settings.chat_ids.length!==1||!/^-[1-9]\d{1,19}$/.test(tg.settings.chat_ids[0])||telegramRoutingConflict('tg_public_1',tg.settings,true,channels))throw Error('destination_policy');
  const fbRoute=routes.find(r=>r.channel_id===fb.id),tgRoute=routes.find(r=>r.channel_id===tg.id);
  if(!fbRoute||tgRoute?.is_enabled!==true)throw Error('route_policy');
  const matches=await tx`SELECT id::text,home_team,away_team,league,match_date::text,status,home_score,away_score,final_result_provider,final_result_verified_at::text FROM public.matches WHERE match_date>=${window.from}::timestamptz AND match_date<${window.to}::timestamptz ORDER BY match_date,id LIMIT 301`;
  // All other destinations are excluded for this single owner-authorized test.
  // The standard fixtures dedupe key prevents a second V2 fixture poster today.
  const plan=planDailySocial({due:{type:'daily_fixtures',day,...window,elapsedMinutes:0,deadlineReached:false},matches,settings,channels:channels.map(c=>({...c,is_enabled:c.is_enabled&&slots.includes(c.channel_key)})),routes:routes.map(r=>r.channel_id===fb.id?{...r,is_enabled:true}:r),templates:[],nowMs:now});
  if(plan.reason!=='planned'||!plan.event||plan.deliveries.length!==2||plan.deliveries.some(d=>!d.contentSnapshot.artworkSpec))return reply({ok:false,error:'no_valid_canonical_fixtures_artwork',reason:plan.reason},409);
  const greeting=new Date(now+3600000).getUTCDay()===1?'Welcome to a new football week!':'Football never stops!';
  for(const d of plan.deliveries){const text=greeting+'\n\n'+d.contentSnapshot.contentText;if(d.contentSnapshot.channelKey==='tg_public_1'&&text.length>1024)continue;d.contentSnapshot.contentText=text;}
  let stamp=null;
  if(!fbRoute.is_enabled){const [row]=await tx`UPDATE public.media_social_event_routes SET is_enabled=true,updated_at=now() WHERE event_key='daily_fixtures' AND channel_id=${fb.id}::uuid AND is_enabled=false RETURNING updated_at::text AS stamp`;if(!row)throw Error('route_changed');stamp=row.stamp;}
  plan.event.policySnapshot={...plan.event.policySnapshot,ownerAcceptanceRun:run,originalFacebookRoute:fbRoute.is_enabled,temporaryFacebookRouteStamp:stamp};
  const result=await persistMatchSocialPlanInTransaction(tx,plan);
  if(result.status!=='queued')throw Error('queue_not_created');
  const deliveries=await tx`SELECT d.id::text,c.channel_key AS slot FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id JOIN public.media_social_channels c ON c.id=d.channel_id WHERE e.policy_snapshot->>'ownerAcceptanceRun'=${run}`;
  if(deliveries.length!==2||deliveries.some(d=>!slots.includes(d.slot)))throw Error('queue_identity');
  return reply({ok:true,action:'prepare',day,matchCount:plan.event.eventPayload.daily.rows.length,deliveries});
 });}catch{return reply({ok:false,error:'acceptance_controller_unconfirmed'},503);}finally{try{await sql.end();}catch{}}
}};
