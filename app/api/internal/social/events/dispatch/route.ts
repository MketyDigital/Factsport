import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import {
  isFactsportSocialMediaProviderReady,isFactsportSocialProviderReady,isFactsportSocialChannelReady,
  withFactsportSocialDispatcherPostgres,type FactsportSocialProvider,
} from '@/lib/adapters/postgres-client';
import { claimNextMatchDelivery,startMatchDelivery,recordMatchDeliveryResult } from '@/lib/media/match-social-dispatch.mjs';
import { dispatchSocialProvider,providerError } from '@/lib/media/social-provider-delivery';
import { matchArtworkSpec } from '@/lib/media/visual-artwork.mjs';
import { renderFactsportArtwork } from '@/lib/media/render-factsport-artwork';
import { renderArtworkMotion } from '@/lib/media/render-artwork-motion';
import { imageDimensions,validImageSignature } from '@/lib/media/image-inspection';
import { isSocialDispatcherRequestAuthorized,isSocialDispatcherProbeAuthorized } from '../../_auth';

export const runtime='edge';
export const dynamic='force-dynamic';
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
const providers:FactsportSocialProvider[]=['meta','telegram','buffer','make'];

export async function POST(request:Request){
  const bindings=env as unknown as Record<string,unknown>;
  // A staging probe can verify the credential and DB identity while all send gates are off.
  const executeAuthorized=bindings.FACTSPORT_MATCH_SOCIAL_DISPATCH_READY==='true'&&await isSocialDispatcherRequestAuthorized(request);
  const probeAuthorized=await isSocialDispatcherProbeAuthorized(request);
  if(!executeAuthorized&&!probeAuthorized)return respond({error:'Not found'},404);
  let command:unknown;
  try{
    const raw=await request.text();
    if(raw.length>1024)return respond({error:'Invalid request'},400);
    command=JSON.parse(raw);
  }catch{return respond({error:'Invalid request'},400);}
  const keys=command&&typeof command==='object'&&!Array.isArray(command)?Object.keys(command):[];
  if(keys.length===1&&keys[0]==='probe'&&(command as {probe?:unknown}).probe===true&&probeAuthorized){
    try{
      const result=await withFactsportSocialDispatcherPostgres(async sql=>{
        const [r]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_social_dispatcher_app'
          AND pg_has_role(current_user,'factsport_v2_social_dispatcher','USAGE') AS identity_ok,
          (SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1) AS dispatch_enabled`;
        if(r?.identity_ok!==true||typeof r.dispatch_enabled!=='boolean')throw Error('identity_or_gate_missing');
        return {status:'probe',identityOk:true,dispatchEnabled:r.dispatch_enabled,runtimeEnabled:bindings.FACTSPORT_MATCH_SOCIAL_DISPATCH_READY==='true'};
      });
      return respond(result);
    }catch{return respond({error:'Match dispatch probe not confirmed'},503);}
  }
  if(!executeAuthorized)return respond({error:'Not found'},404);
  if(keys.length!==1||keys[0]!=='execute'||(command as {execute?:unknown}).execute!==true)return respond({error:'Explicit execution required'},400);
  const readyProviders=providers.filter(isFactsportSocialProviderReady);
  const imageProviders=readyProviders.filter(p=>(p==='meta'||p==='telegram'||(p==='buffer'&&bindings.FACTSPORT_BUFFER_TRANSPORT==='direct'))&&isFactsportSocialMediaProviderReady(p));
  try{
    return await withFactsportSocialDispatcherPostgres(async sql=>{
      const claimed=await claimNextMatchDelivery(sql,{workerId:crypto.randomUUID(),readyProviders,imageProviders});
      if(claimed.status!=='claimed'||!claimed.job)return respond({status:claimed.status});
      const job=claimed.job;
      let upload:Blob|undefined;
      if(job.artworkSpec){
        try{
          // Reconstruct from the committed canonical public event, never from a request image URL.
          const spec=matchArtworkSpec(job.eventType,job.eventPayload?.match);
          if(!spec||JSON.stringify(spec)!==JSON.stringify(job.artworkSpec)){
            // PostgreSQL JSONB can reorder object keys; compare the known fields.
            if(!spec||!['type','label','accent','ink','scene','title','category','altText'].every(key=>(spec as Record<string,unknown>)[key]===job.artworkSpec[key])||JSON.stringify(spec.lines)!==JSON.stringify(job.artworkSpec.lines))throw Error('artwork_snapshot_mismatch');
          }
          const png=new Uint8Array(await renderFactsportArtwork(spec!).arrayBuffer());
          const dimensions=imageDimensions('image/png',png);
          if(!validImageSignature('image/png',png)||png.byteLength>2_500_000||dimensions?.width!==1200||dimensions.height!==630)throw Error('invalid_original_artwork');
          const motion=job.provider==='telegram'&&bindings.FACTSPORT_MATCH_SOCIAL_TELEGRAM_MOTION_READY==='true';
          const bytes=motion?renderArtworkMotion(png):png;
          upload=new Blob([new Uint8Array(bytes)],{type:motion?'image/gif':'image/png'});
        }catch{
          return respond(await recordMatchDeliveryResult(sql,job,providerError('retryable_failure','artwork_render_failed','Original artwork could not be prepared.'),{beforeHandoff:true}));
        }
      }
      if(!isFactsportSocialChannelReady(job.provider as FactsportSocialProvider,job.channelKey)||(upload&&!isFactsportSocialMediaProviderReady(job.provider as FactsportSocialProvider))){
        return respond(await recordMatchDeliveryResult(sql,job,providerError('retryable_failure','provider_not_ready','Provider readiness changed.'),{beforeHandoff:true}));
      }
      if(!(await startMatchDelivery(sql,job))){
        return respond(await recordMatchDeliveryResult(sql,job,providerError('permanent_failure','channel_no_longer_eligible','Dispatch policy or destination changed.'),{beforeHandoff:true}));
      }
      let receipt;
      try{
        // Only the committed handoff marker permits a network request.
        receipt=await dispatchSocialProvider({...job,publicationId:job.eventId,media:[],upload});
      }catch{
        receipt=providerError('unknown_result','provider_result_unknown','Provider outcome requires reconciliation.');
      }
      return respond(await recordMatchDeliveryResult(sql,job,receipt));
    });
  }catch{
    // Do not leak provider tokens, destination IDs, match payloads or credentials.
    return respond({error:'Match dispatch not confirmed'},503);
  }
}
