'use server';
import { env } from 'cloudflare:workers';
import { LEGACY_RECEIPT,planLegacyMatchRouteRestore,sameLegacyRoutePlan } from '@/lib/media/legacy-match-route-restore.mjs';
import { revalidatePath } from 'next/cache';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';

const dailyEvents=new Set(['daily_fixtures','daily_results']);
const events=new Set(['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded',...Array.from(dailyEvents)]);
const dailyPlaceholders=new Set(['AI_TEXT','MATCH_LIST','LINK','DATE','COUNT']);
const placeholders=new Set(['HOME','AWAY','H_SCORE','A_SCORE','LINK','TIME','SCORER','STATUS','HASHTAGS','STAKES','ROUND','GROUP','CTA','PRE_CTA']);
const lineupChannels=new Set(['buf_x1','buf_x2','fb1','make1']);
type RouteInput={channelId:string;eventKey:string;enabled:boolean;template:string};
export async function saveMatchEventRoute(input:RouteInput):Promise<{success:boolean;error?:string}>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 if(!input||!events.has(input.eventKey)||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(input.channelId)||typeof input.enabled!=='boolean'||typeof input.template!=='string'||input.template.length>10000)return {success:false,error:'Invalid event routing configuration.'};
 const template=input.template.trim();
 const daily=dailyEvents.has(input.eventKey);
 const allowed=daily?dailyPlaceholders:placeholders;
 if(daily&&template&&!/\[(AI_TEXT|MATCH_LIST)\]/.test(template))return {success:false,error:'Daily templates must include [MATCH_LIST] or [AI_TEXT] for the factual match list.'};
 if(/<\/?[a-z][^>]*>|https?:\/\/|\b(?:bet now|place (?:a |your )?bet|bonus code|free bet|bookmaker|wager|pro slip)\b/i.test(template)||Array.from(template.matchAll(/\[([A-Z_]+)\]/g)).some(m=>!allowed.has(m[1])))return {success:false,error:'Use plain public Media copy and supported placeholders. Use [LINK] for the canonical match URL.'};
 try{
  await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   const [channel]=await tx`SELECT channel_key,surface_scope FROM public.media_social_channels WHERE id=${input.channelId}::uuid FOR SHARE`;
   if(!channel||channel.surface_scope!=='public_media')throw Error('invalid_channel');
   if(input.eventKey==='lineups'&&input.enabled&&!lineupChannels.has(String(channel.channel_key)))throw Error('lineup_route_restricted');
   if(daily&&input.enabled&&channel.channel_key==='tg_general')throw Error('daily_telegram_requires_independent_slot');
   await tx`INSERT INTO public.media_social_event_routes(event_key,channel_id,is_enabled) VALUES(${input.eventKey},${input.channelId}::uuid,${input.enabled})
     ON CONFLICT(event_key,channel_id) DO UPDATE SET is_enabled=excluded.is_enabled,updated_at=now()`;
   await tx`INSERT INTO public.media_social_event_templates(event_key,channel_id,template_text,updated_by) VALUES(${input.eventKey},${input.channelId}::uuid,${template},${auth.user.domainUserId}::uuid)
     ON CONFLICT(event_key,channel_id) DO UPDATE SET template_text=excluded.template_text,updated_by=excluded.updated_by,updated_at=now()`;
   await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'match_route_configured',eventKey:input.eventKey,channelId:input.channelId,enabled:input.enabled,customTemplate:!!template})}::text::jsonb)`;
  }));
  revalidatePath('/admin/social');return {success:true};
 }catch{return {success:false,error:'Routing change not saved. Verify destination and permissions; starting XI routes retain the reviewed legacy allowlist.'};}
}
export async function saveMatchAutomationPolicy(input:{enabled:boolean;images:boolean;fallback:boolean;timezone:string}):Promise<{success:boolean;error?:string}>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 if(!input||[input.enabled,input.images,input.fallback].some(x=>typeof x!=='boolean')||typeof input.timezone!=='string'||input.timezone.length>100)return {success:false,error:'Invalid automation policy.'};
 try{new Intl.DateTimeFormat('en',{timeZone:input.timezone}).format();}catch{return {success:false,error:'Enter a valid IANA timezone.'};}
 try{
  await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   await tx`UPDATE public.media_social_automation_settings SET is_enabled=${input.enabled},images_enabled=${input.images},fallback_first_match_when_no_vip_today=${input.fallback},timezone=${input.timezone},updated_at=now() WHERE singleton_id=1`;
   await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'match_policy_configured',...input})}::text::jsonb)`;
  }));
  revalidatePath('/admin/social');return {success:true};
 }catch{return {success:false,error:'Automation policy could not be saved.'};}
}

export async function saveMatchVip(input:{kind:'team'|'league';name:string;enabled:boolean}):Promise<{success:boolean;error?:string}>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 if(!input||!['team','league'].includes(input.kind)||typeof input.name!=='string'||typeof input.enabled!=='boolean')return {success:false,error:'Invalid VIP rule.'};
 const name=input.name.trim().replace(/\s+/g,' ');
 if(!name||name.length>120||/[<>\x00-\x1f]/.test(name))return {success:false,error:'Enter a valid team or league name.'};
 const normalized=name.toLowerCase();
 const source=input.enabled?'admin_added':'admin_disabled';
 try{
  await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   if(input.kind==='team')await tx`INSERT INTO public.media_social_vip_teams(normalized_name,display_name,source,is_enabled) VALUES(${normalized},${name},${source},${input.enabled})
     ON CONFLICT(normalized_name) DO UPDATE SET is_enabled=excluded.is_enabled,source=excluded.source,updated_at=now()`;
   else await tx`INSERT INTO public.media_social_vip_leagues(normalized_name,display_name,source,is_enabled) VALUES(${normalized},${name},${source},${input.enabled})
     ON CONFLICT(normalized_name) DO UPDATE SET is_enabled=excluded.is_enabled,source=excluded.source,updated_at=now()`;
   await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'match_vip_configured',kind:input.kind,name,enabled:input.enabled})}::text::jsonb)`;
  }));
  revalidatePath('/admin/social');return {success:true};
 }catch{return {success:false,error:'VIP rule not saved.'};}
}

/** Restore only explicitly saved match-event routing flags, never activate a channel. */
export async function restoreVerifiedLegacyMatchRoutes(expected:unknown):Promise<{success:boolean;error?:string;changed?:number}>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 if(env.FACTSPORT_ENVIRONMENT!=='staging')return {success:false,error:'Legacy restore is restricted to staging.'};
 if(!Array.isArray(expected)||expected.length>56)return {success:false,error:'Invalid reviewed route changes.'};
 try{
  const changed=await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   const [policy]=await tx`SELECT is_enabled FROM public.media_social_automation_settings WHERE singleton_id=1 FOR UPDATE`;
   if(!policy||policy.is_enabled!==false)throw Error('automation_enabled');
   const channels=await tx`SELECT id::text,channel_key,is_enabled FROM public.media_social_channels WHERE surface_scope='public_media' ORDER BY channel_key FOR UPDATE`;
   if(!channels.length||channels.some(c=>c.is_enabled!==false))throw Error('channels_enabled');
   const routes=await tx`SELECT r.event_key,r.channel_id::text,r.is_enabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' ORDER BY r.event_key,r.channel_id FOR UPDATE OF r`;
   const plan=planLegacyMatchRouteRestore(channels,routes);
   if(!sameLegacyRoutePlan(expected,plan))throw Error('review_stale');
   for(const change of plan){
    const updated=await tx`UPDATE public.media_social_event_routes SET is_enabled=${change.after},updated_at=now() WHERE event_key=${change.eventKey} AND channel_id=${change.channelId}::uuid AND is_enabled=${change.before} RETURNING channel_id`;
    if(updated.length!==1)throw Error('review_stale');
   }
   if(plan.length)await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'verified_legacy_match_route_restore',receipt:LEGACY_RECEIPT,changed:plan.length})}::text::jsonb)`;
   return plan.length;
  }));
  revalidatePath('/admin/social');
  return {success:true,changed};
 }catch{return {success:false,error:'Restore not applied. All public channels and match automation must be disabled; refresh and review the current route changes.'};}
}

export async function saveDailySocialPolicy(input:{fixturesEnabled:boolean;resultsEnabled:boolean;fixturesMinute:number;resultsMinute:number}):Promise<{success:boolean;error?:string}>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 if(!input||typeof input.fixturesEnabled!=='boolean'||typeof input.resultsEnabled!=='boolean'||[input.fixturesMinute,input.resultsMinute].some(n=>!Number.isInteger(n)||n<0||n>1439))return {success:false,error:'Enter valid schedule times.'};
 if(input.resultsMinute<1375||input.resultsMinute>1379)return {success:false,error:'Choose a same-day results deadline between 23:55 and 23:59 WAT.'};
 try{
  await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   const rows=await tx`UPDATE public.media_social_automation_settings SET daily_fixtures_enabled=${input.fixturesEnabled},daily_results_enabled=${input.resultsEnabled},daily_fixtures_minute_utc=${input.fixturesMinute},daily_results_minute_utc=${input.resultsMinute},updated_at=now() WHERE singleton_id=1 RETURNING singleton_id`;
   if(rows.length!==1)throw Error('daily_policy_missing');
   await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'daily_social_policy_configured',...input})}::text::jsonb)`;
  }));
  revalidatePath('/admin/social');return {success:true};
 }catch{return {success:false,error:'Daily social policy could not be saved. Verify migration and permissions.'};}
}
