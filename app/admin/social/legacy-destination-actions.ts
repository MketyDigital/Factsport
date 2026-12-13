'use server';
import {env} from 'cloudflare:workers';
import {revalidatePath} from 'next/cache';
import {authorizeMediaEditorialAction} from '@/app/lib/admin/v2-editorial-authorization';
import {withFactsportEditorialPostgres} from '@/lib/adapters/postgres-client';
import {parseLegacyDestinationPlan,planLegacyDestinationChanges,destinationReviewKey} from '@/lib/media/legacy-destination-restore.mjs';

type Result={success:boolean;error?:string;reviewKey?:string;changes?:{key:string;provider:string;daily:string[]}[];changed?:number};
async function runRestore(reviewKey?:string):Promise<Result>{
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false,error:auth.error};
 const b=env as unknown as Record<string,unknown>;
 if(b.FACTSPORT_ENVIRONMENT!=='staging'||b.FACTSPORT_MEDIA_AUTOMATION_READY==='true'||b.FACTSPORT_MATCH_SOCIAL_DISPATCH_READY==='true')return {success:false,error:'Restore requires staging with execution disabled.'};
 const plan=parseLegacyDestinationPlan(b.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN);
 if(!plan)return {success:false,error:'No validated legacy destination plan is available in this deployment.'};
 try{
  const result=await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
   await tx`SELECT pg_advisory_xact_lock(245,1)`;
   const [policy]=await tx`SELECT is_enabled,daily_fixtures_enabled,daily_results_enabled FROM public.media_social_automation_settings WHERE singleton_id=1 FOR UPDATE`;
   if(!policy||policy.is_enabled!==false||policy.daily_fixtures_enabled!==false||policy.daily_results_enabled!==false)throw Error('automation_enabled');
   const channels=await tx`SELECT id::text,channel_key,provider,is_enabled,supports_media,surface_scope,settings FROM public.media_social_channels WHERE surface_scope='public_media' ORDER BY channel_key FOR UPDATE`;
   const routes=await tx`SELECT r.event_key,r.channel_id::text,r.is_enabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' AND r.event_key IN ('daily_fixtures','daily_results') ORDER BY r.event_key,r.channel_id FOR UPDATE OF r`;
   const changes=planLegacyDestinationChanges(plan,channels,routes);
   const key=await destinationReviewKey(changes);
   if(reviewKey===undefined)return {success:true,reviewKey:key,changes:changes.map(c=>({key:c.key,provider:c.provider,daily:c.daily}))};
   if(reviewKey!==key)throw Error('review_changed');
   for(const c of changes){
    const updated=await tx`UPDATE public.media_social_channels SET settings=${JSON.stringify(c.settings)}::text::jsonb,updated_at=now() WHERE id=${c.channelId}::uuid AND settings='{}'::jsonb AND is_enabled=false RETURNING id`;
    if(updated.length!==1)throw Error('destination_changed');
    for(const event of c.daily){
     const r=await tx`UPDATE public.media_social_event_routes SET is_enabled=true,updated_at=now() WHERE channel_id=${c.channelId}::uuid AND event_key=${event} AND is_enabled=false RETURNING channel_id`;
     if(r.length!==1)throw Error('route_changed');
    }
   }
   if(changes.length)await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${auth.user.domainUserId}::uuid,'social_channel_configured',${JSON.stringify({operation:'legacy_public_destination_restore',source:plan.source,channels:changes.map(c=>c.key),changed:changes.length})}::text::jsonb)`;
   return {success:true,changed:changes.length};
  }));
  if(reviewKey!==undefined)revalidatePath('/admin/social');
  return result;
 }catch{return {success:false,error:'Restore refused. Verify migration 0068, disabled automation and empty or matching destination settings; reload the review. Existing settings were not overwritten.'};}
}
export async function previewLegacyDestinationRestore():Promise<Result>{return runRestore();}
export async function applyLegacyDestinationRestore(reviewKey:string):Promise<Result>{
 if(typeof reviewKey!=='string'||!/^[a-f0-9]{64}$/.test(reviewKey))return {success:false,error:'Review the current destination plan first.'};
 return runRestore(reviewKey);
}
