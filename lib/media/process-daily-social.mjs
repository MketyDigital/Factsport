import {dueDailySocial,planDailySocial,watDay,dailyWindow,allRecordedMatchesFinished} from './daily-social.mjs';
import {persistMatchSocialPlanInTransaction} from './persist-match-social-plan.mjs';

// Same restricted automation role, transaction ledger and scheduler as live
// match events. No AI, HTTP calls, new jobs infrastructure or fabricated match.
/** @param {any} sql @param {{nowMs?:number,prepareType?:string|null,preview?:boolean}} options */
export async function processNextDailySocial(sql,{nowMs=Date.now(),prepareType=null,preview=false}={}){
 if(!Number.isFinite(nowMs)||prepareType!==null&&!['daily_fixtures','daily_results'].includes(prepareType)||preview&&!prepareType)throw Error('invalid_daily_clock');
 return sql.begin(async tx=>{
  const [identity]=await tx`SELECT current_database()='factsport_v2' AS database_ok,
   pg_has_role(current_user,'factsport_v2_media_automation_writer','USAGE') AS role_ok,
   current_user IN ('factsport_v2_media_automation_writer','factsport_v2_media_automation_writer_app') AS principal_ok`;
  if(!identity?.database_ok||!identity.role_ok||!identity.principal_ok)throw Error('invalid_daily_social_identity');
  const [control]=await tx`SELECT capture_enabled,dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1`;
  // Compatible with staging before additive migration 0068 is applied.
  const [raw]=await tx`SELECT to_jsonb(s)::text AS settings FROM public.media_social_automation_settings s WHERE singleton_id=1`;
  const settings=raw?JSON.parse(raw.settings):null;
  if(settings?.is_enabled!==true||(!prepareType&&control?.capture_enabled!==true)||(prepareType&&(control?.capture_enabled!==false||control?.dispatch_enabled!==false)))return {status:'disabled',deliveries:0};
  let due=dueDailySocial(settings,nowMs);
  if(prepareType){
   due=due.filter(x=>x.type===prepareType);
   // Today's genuine fixture list may be explicitly prepared before its ordinary slot.
   if(prepareType==='daily_fixtures'&&settings.daily_fixtures_enabled===true&&!due.length){const day=watDay(nowMs);due=[{type:prepareType,day,...dailyWindow(day),elapsedMinutes:0,deadlineReached:false}];}
  }
  if(!due.length)return {status:'empty',deliveries:0};
  const [lock]=await tx`SELECT pg_try_advisory_xact_lock(254,1) AS acquired`;
  if(!lock?.acquired)return {status:'empty',deliveries:0};
  for(const window of due){
   const key=window.type+':'+window.day;
   const [existing]=await tx`SELECT id FROM public.media_social_match_events WHERE dedupe_key=${key}`;
   if(existing){if(prepareType)return {status:'duplicate',deliveries:0};continue;}
   const matches=await tx`SELECT id::text,home_team,away_team,league,match_date::text,status,home_score,away_score,final_result_provider,final_result_verified_at::text
    FROM public.matches WHERE match_date>=${window.from}::timestamptz AND match_date<${window.to}::timestamptz ORDER BY match_date,id LIMIT 301`;
   if(window.type==='daily_results'&&!window.deadlineReached&&!allRecordedMatchesFinished(matches)){if(prepareType)return {status:'awaiting_last_match',deliveries:0};continue;}
   const channels=await tx`SELECT id::text,channel_key,provider,is_enabled,supports_media,surface_scope,settings FROM public.media_social_channels`;
   const routes=await tx`SELECT event_key,channel_id::text,is_enabled FROM public.media_social_event_routes WHERE event_key=${window.type}`;
   const templates=await tx`SELECT event_key,channel_id::text,template_text,updated_at FROM public.media_social_event_templates WHERE event_key=${window.type}`;
   const plan=planDailySocial({due:window,matches,settings,channels,routes,templates,nowMs});
   if(plan.reason!=='planned'){if(prepareType)return {status:plan.reason,deliveries:0};continue;}
   if(preview)return {status:'preview',day:window.day,type:window.type,matchCount:plan.event.eventPayload.daily.rows.length,deliveries:plan.deliveries.map(d=>({channelKey:d.contentSnapshot.channelKey,provider:d.contentSnapshot.provider,contentText:d.contentSnapshot.contentText,artwork:!!d.contentSnapshot.artworkSpec}))};
   const result=await persistMatchSocialPlanInTransaction(tx,plan);
   if(result.status==='queued')return result;
  }
  return {status:'empty',deliveries:0};
 });
}
