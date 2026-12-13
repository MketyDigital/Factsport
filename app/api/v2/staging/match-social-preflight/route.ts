import { env } from 'cloudflare:workers';
import { metaTokenForChannel } from '@/lib/media/direct-social-provider-policy.mjs';
import { NextResponse } from 'next/server';
import { withFactsportMediaAutomationPostgres,withFactsportSocialDispatcherPostgres,isFactsportSocialChannelReady,isFactsportSocialMediaProviderReady,type FactsportSocialProvider } from '@/lib/adapters/postgres-client';

export const runtime='edge';
export const dynamic='force-dynamic';
const response=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function stagingAuthorized(request:Request){
  const expected=env.FACTSPORT_STAGING_TOKEN||'',supplied=request.headers.get('x-factsport-staging-token')||'';
  if(env.FACTSPORT_ENVIRONMENT!=='staging'||expected.length<32||expected.length>4096||!supplied||supplied.length>4096)return false;
  const enc=new TextEncoder();
  const [a,b]=await Promise.all([expected,supplied].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
  const x=new Uint8Array(a),y=new Uint8Array(b);let difference=0;
  for(let i=0;i<x.length;i++)difference|=x[i]^y[i];
  return difference===0;
}
export async function GET(request:Request){
  if(!(await stagingAuthorized(request)))return response({error:'Not found'},404);
  const b=env as unknown as Record<string,unknown>;
  const bound=(key:string)=>Boolean((b[key] as {connectionString?:string}|undefined)?.connectionString);
  const automationBound=bound('FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE');
  const dispatcherBound=bound('FACTSPORT_SOCIAL_DISPATCHER_HYPERDRIVE');
  let automation:unknown=null,dispatcher:unknown=null;
  let destinationReadiness:unknown=null;
  const adapterConfigured=(()=>{
    try{
      const u=new URL(String(b.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL||''));
      return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&typeof b.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN==='string'&&b.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN.length>=32;
    }catch{return false;}
  })();
  const credentialConfigured=(provider:string,key:string)=>{
    if(provider==='meta')return metaTokenForChannel(b,key).length>=40;
    if(provider==='telegram')return typeof b.FACTSPORT_TELEGRAM_BOT_TOKEN==='string'&&/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(b.FACTSPORT_TELEGRAM_BOT_TOKEN);
    if(provider==='buffer'&&b.FACTSPORT_BUFFER_TRANSPORT==='direct')return typeof b.FACTSPORT_BUFFER_API_KEY==='string'&&b.FACTSPORT_BUFFER_API_KEY.length>=32;
    return adapterConfigured;
  };
  try{
    if(automationBound)automation=await withFactsportMediaAutomationPostgres(async sql=>{
      const [r]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_media_automation_writer_app'
        AND pg_has_role(current_user,'factsport_v2_media_automation_writer','USAGE') AS identity_ok,
        has_table_privilege(current_user,'public.media_social_match_transitions','SELECT') AS can_read_capture,
        has_column_privilege(current_user,'public.media_social_match_transitions','status','UPDATE') AS can_process_capture,
        has_table_privilege(current_user,'public.media_social_match_events','INSERT') AS can_insert_events,
        has_table_privilege(current_user,'public.media_social_match_deliveries','INSERT') AS can_insert_deliveries,
        NOT has_column_privilege(current_user,'public.media_social_capture_control','capture_enabled','UPDATE')
          AND NOT has_column_privilege(current_user,'public.media_social_capture_control','dispatch_enabled','UPDATE')
          AND NOT has_column_privilege(current_user,'public.media_social_match_delivery_attempts','provider_started_at','UPDATE')
          AND NOT has_any_column_privilege(current_user,'public.matches','UPDATE')
          AND NOT has_table_privilege(current_user,'public.predictions','SELECT,INSERT,UPDATE,DELETE')
          AND NOT has_table_privilege(current_user,'public.editorial_articles','SELECT,INSERT,UPDATE,DELETE') AS isolation_ok,
        (SELECT capture_enabled FROM public.media_social_capture_control WHERE singleton_id=1) AS capture_enabled,
        (SELECT is_enabled FROM public.media_social_automation_settings WHERE singleton_id=1) AS automation_enabled`;
      if(!r||r.identity_ok!==true||r.can_read_capture!==true||r.can_process_capture!==true||r.can_insert_events!==true||r.can_insert_deliveries!==true||r.isolation_ok!==true)throw Error('automation_identity_or_grants');
      return r;
    });
    if(dispatcherBound)dispatcher=await withFactsportSocialDispatcherPostgres(async sql=>{
      const [r]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_social_dispatcher_app'
        AND pg_has_role(current_user,'factsport_v2_social_dispatcher','USAGE') AS identity_ok,
        has_table_privilege(current_user,'public.media_social_match_deliveries','SELECT,UPDATE') AS can_claim_deliveries,
        has_table_privilege(current_user,'public.media_social_match_delivery_attempts','SELECT,INSERT') AS can_record_attempts,
        has_column_privilege(current_user,'public.media_social_match_delivery_attempts','provider_started_at','UPDATE') AS can_start_provider,
        NOT has_column_privilege(current_user,'public.media_social_capture_control','dispatch_enabled','UPDATE')
          AND NOT has_table_privilege(current_user,'public.matches','SELECT')
          AND NOT has_any_column_privilege(current_user,'public.matches','UPDATE')
          AND NOT has_table_privilege(current_user,'public.predictions','SELECT,INSERT,UPDATE,DELETE')
          AND NOT has_table_privilege(current_user,'public.editorial_articles','SELECT,INSERT,UPDATE,DELETE') AS isolation_ok,
        (SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1) AS dispatch_enabled`;
      if(!r||r.identity_ok!==true||r.can_claim_deliveries!==true||r.can_record_attempts!==true||r.can_start_provider!==true||r.isolation_ok!==true)throw Error('dispatcher_identity_or_grants');
      return r;
    });
    if(dispatcherBound)destinationReadiness=await withFactsportSocialDispatcherPostgres(async sql=>{
      const rows=await sql`SELECT channel_key,provider,is_enabled,supports_media,
        CASE provider
          WHEN 'meta' THEN COALESCE(length(settings->>'page_id')>0,false)
          WHEN 'buffer' THEN COALESCE(length(settings->>'profile_id')>0,false)
          WHEN 'make' THEN COALESCE(length(settings->>'route_key')>0,false)
          WHEN 'telegram' THEN CASE WHEN jsonb_typeof(settings->'chat_ids')='array' THEN jsonb_array_length(settings->'chat_ids')>0 ELSE false END
          ELSE false
        END AS destination_configured
        FROM public.media_social_channels
        WHERE surface_scope='public_media' AND provider IN ('meta','buffer','make','telegram')
          AND channel_key IN ('fb1','fb2','buf_x1','buf_x2','buf_fb1','buf_fb2','make1','make2','tg_general','tg_public_1','tg_public_2','tg_public_3','tg_public_4','tg_public_5')
        ORDER BY channel_key`;
      return rows.map(r=>({
        channelKey:r.channel_key,provider:r.provider,enabled:r.is_enabled===true,
        destinationConfigured:r.destination_configured===true,
        credentialConfigured:credentialConfigured(String(r.provider),String(r.channel_key)),
        providerReady:isFactsportSocialChannelReady(r.provider as FactsportSocialProvider,String(r.channel_key)),
        artworkEnabled:r.supports_media===true,
        mediaReady:isFactsportSocialMediaProviderReady(r.provider as FactsportSocialProvider)
      }));
    });
    // Presence only: never expose token values, lengths or hashes.
    const configured=(key:string)=>b[key]!==undefined&&b[key]!==null&&b[key]!=='';
    return response({ok:true,automationBound,dispatcherBound,automation,dispatcher,destinationReadiness,
      processCredentialConfigured:configured('FACTSPORT_MEDIA_AUTOMATION_TOKEN'),
      dispatchCredentialConfigured:configured('FACTSPORT_SOCIAL_DISPATCH_TOKEN'),
      processRuntimeEnabled:b.FACTSPORT_MEDIA_AUTOMATION_READY==='true',
      dispatchRuntimeEnabled:b.FACTSPORT_MATCH_SOCIAL_DISPATCH_READY==='true',
      motionRuntimeEnabled:b.FACTSPORT_MATCH_SOCIAL_TELEGRAM_MOTION_READY==='true'});
  }catch{return response({ok:false,error:'Match social runtime identity or schema check failed',automationBound,dispatcherBound},503);}
}
