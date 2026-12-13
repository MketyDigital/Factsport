'use server';
import {env} from 'cloudflare:workers';
import {authorizeMediaEditorialAction} from '@/app/lib/admin/v2-editorial-authorization';
import {withFactsportEditorialPostgres} from '@/lib/adapters/postgres-client';
import {parseLegacyDestinationPlan,planLegacyDestinationChanges} from '@/lib/media/legacy-destination-restore.mjs';
import {inspectDirectProviderIdentities} from '@/lib/media/direct-provider-identity-check.mjs';

export async function verifyRestoredPublicProviderIdentities(){
 const auth=await authorizeMediaEditorialAction('social_admin');
 if(!auth.ok)return {success:false as const,error:auth.error};
 const b=env as unknown as Record<string,unknown>;
 if(b.FACTSPORT_ENVIRONMENT!=='staging'||['FACTSPORT_SOCIAL_DISPATCH_READY','FACTSPORT_MEDIA_AUTOMATION_READY','FACTSPORT_MATCH_SOCIAL_DISPATCH_READY'].some(k=>b[k]==='true'))return {success:false as const,error:'Provider inspection requires disabled staging execution.'};
 const plan=parseLegacyDestinationPlan(b.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN);
 if(!plan)return {success:false as const,error:'The reviewed legacy destination handoff is unavailable.'};
 try{
  const channels=await withFactsportEditorialPostgres(async sql=>{
   const [policy]=await sql`SELECT is_enabled,daily_fixtures_enabled,daily_results_enabled FROM public.media_social_automation_settings WHERE singleton_id=1`;
   if(!policy||policy.is_enabled!==false||policy.daily_fixtures_enabled!==false||policy.daily_results_enabled!==false)throw Error('automation_enabled');
   const rows=await sql`SELECT id::text,channel_key,provider,surface_scope,is_enabled,supports_media,settings FROM public.media_social_channels WHERE surface_scope='public_media' ORDER BY channel_key`;
   if(rows.some(c=>c.is_enabled!==false))throw Error('channels_enabled');
   const routes=await sql`SELECT r.event_key,r.channel_id::text,r.is_enabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' AND r.event_key IN ('daily_fixtures','daily_results')`;
   if(planLegacyDestinationChanges(plan,rows,routes).length!==0)throw Error('restore_incomplete');
   return rows;
  });
  return {success:true as const,report:await inspectDirectProviderIdentities(channels,b)};
 }catch{return {success:false as const,error:'Identity check could not complete. Confirm the reviewed six mappings are saved and all channels and automation are disabled.'};}
}
