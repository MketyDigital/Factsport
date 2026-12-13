import {SCORER_GRACE_MS,needsDelayedScorer,enrichDelayedScorer} from './delayed-scorer.mjs';
import { planMatchSocialDeliveries } from './match-social-routing.mjs';
import { persistMatchSocialPlanInTransaction } from './persist-match-social-plan.mjs';

const MAX_TRANSITION_AGE_MS=15*60*1000;
const parse = value => typeof value==='string'?JSON.parse(value):value;

// Invoke with the dedicated automation-writer connection only. A locked
// transition, its event, all delivery rows and its decision commit together.
export async function processNextMatchSocialTransition(sql,{nowMs=Date.now()}={}){
  if(!Number.isFinite(nowMs))throw Error('invalid_processing_clock');
  return sql.begin(async tx=>{
    const identity=await tx`SELECT current_database() AS database,current_user AS role,
      pg_has_role(current_user,'factsport_v2_media_automation_writer','USAGE') AS inherits_automation`;
    const principal=identity[0];
    const accepted=principal?.role==='factsport_v2_media_automation_writer'||
      (principal?.role==='factsport_v2_media_automation_writer_app'&&principal.inherits_automation===true);
    if(principal?.database!=='factsport_v2'||!accepted)throw Error('invalid_media_automation_identity');
    const control=await tx`SELECT capture_enabled FROM public.media_social_capture_control WHERE singleton_id=1`;
    const settingsRows=await tx`SELECT is_enabled,images_enabled,timezone,frontend_base_url,fallback_first_match_when_no_vip_today,updated_at
      FROM public.media_social_automation_settings WHERE singleton_id=1`;
    const settings=settingsRows[0];
    if(control[0]?.capture_enabled!==true||settings?.is_enabled!==true)return {status:'disabled',deliveries:0};
    const rows=await tx`
      SELECT t.id::text AS id,t.old_snapshot::text AS old_snapshot,t.new_snapshot::text AS new_snapshot,t.captured_at
      FROM public.media_social_match_transitions t
      WHERE t.status='pending' AND (t.decision IS DISTINCT FROM 'awaiting_goal_commentary' OR t.captured_at <= ${new Date(nowMs-SCORER_GRACE_MS).toISOString()}::timestamptz) AND NOT EXISTS (
        SELECT 1 FROM public.media_social_match_transitions older
        WHERE older.match_id=t.match_id AND older.status='pending' AND older.id<t.id
      )
      ORDER BY t.id LIMIT 1 FOR UPDATE OF t SKIP LOCKED
    `;
    const row=rows[0];
    if(!row)return {status:'empty',deliveries:0};
    const finish=async(status,decision,deliveries=0)=>{
      await tx`UPDATE public.media_social_match_transitions SET status=${status},decision=${decision},processed_at=now()
        WHERE id=${row.id}::bigint AND status='pending'`;
      return {status,decision,deliveries};
    };
    const capturedMs=Date.parse(row.captured_at);
    if(!Number.isFinite(capturedMs)||capturedMs>nowMs+60_000||nowMs-capturedMs>MAX_TRANSITION_AGE_MS)return finish('skipped','stale_transition');
    const oldMatch=parse(row.old_snapshot);
    let newMatch=parse(row.new_snapshot);
    if(needsDelayedScorer(oldMatch,newMatch,capturedMs)){
      const later=await tx`
        SELECT new_snapshot::text,captured_at FROM public.media_social_match_transitions
        WHERE match_id=${newMatch.id}::uuid AND id>${row.id}::bigint
          AND captured_at<=${new Date(capturedMs+SCORER_GRACE_MS).toISOString()}::timestamptz
        ORDER BY id LIMIT 21
      `;
      const enriched=enrichDelayedScorer(oldMatch,newMatch,capturedMs,later);
      if(!enriched.resolved&&nowMs-capturedMs<SCORER_GRACE_MS){
        await tx`UPDATE public.media_social_match_transitions SET decision='awaiting_goal_commentary' WHERE id=${row.id}::bigint AND status='pending'`;
        // Existing scheduler recognizes empty and stops this tick. The next
        // invocation can process other matches; same-match order is preserved.
        return {status:'empty',decision:'awaiting_goal_commentary',deliveries:0};
      }
      newMatch=enriched.match;
    }
    const channels=await tx`SELECT id::text,channel_key,provider,is_enabled,supports_media,surface_scope,settings FROM public.media_social_channels`;
    const routes=await tx`SELECT event_key,channel_id::text,is_enabled FROM public.media_social_event_routes`;
    const templates=await tx`SELECT event_key,channel_id::text,template_text,updated_at FROM public.media_social_event_templates`;
    const vipTeams=await tx`SELECT normalized_name,display_name,is_enabled FROM public.media_social_vip_teams`;
    const vipLeagues=await tx`SELECT normalized_name,display_name,is_enabled FROM public.media_social_vip_leagues`;
    // +/-36 hours safely contains the complete local day, including DST.
    // If the bounded projection is truncated, the planner refuses fallback.
    const dayMatches=await tx`
      SELECT id::text,home_team,away_team,league,match_date FROM public.matches
      WHERE match_date >= ${new Date(capturedMs).toISOString()}::timestamptz-interval '36 hours'
        AND match_date <= ${new Date(capturedMs).toISOString()}::timestamptz+interval '36 hours'
      ORDER BY match_date,id LIMIT 1001
    `;
    const inputs={oldMatch,newMatch,settings,channels,routes,templates,vipTeams,vipLeagues,
      dayMatches,dayMatchesComplete:dayMatches.length<=1000,nowMs:capturedMs};
    const primary=planMatchSocialDeliveries(inputs);
    const lineup=primary.event?.eventType==='lineups'?null:planMatchSocialDeliveries({...inputs,onlyLineups:true});
    const plans=[primary,lineup].filter(p=>p?.reason==='planned');
    if(!plans.length)return finish('skipped',primary.reason);
    let deliveries=0,queued=false;
    for(const plan of plans){
      const result=await persistMatchSocialPlanInTransaction(tx,plan);
      deliveries+=result.deliveries;
      queued||=result.status==='queued';
    }
    return finish(queued?'queued':'duplicate',queued?'queued':'duplicate',deliveries);
  });
}
