import 'server-only';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import { factsportMediaBucket } from '@/lib/adapters/factsport-cloudflare-bindings';
import { imageDimensions,validImageSignature,MAX_EDITORIAL_IMAGE_BYTES } from '@/lib/media/image-inspection';
import { ARTWORK_VERSION,editorialArtworkSpec,editorialLeadMatch } from '@/lib/media/visual-artwork.mjs';
import { renderFactsportArtwork,renderEditorialCover } from '@/lib/media/render-factsport-artwork';
import {loadMatchPosterAssets} from '@/lib/media/match-poster-assets';

// The caller supplies a server-loaded saved revision or already-validated AI
// snapshot. No browser URLs or arbitrary external artwork may enter this path.
export async function createPrivateGeneratedCover(input:{articleId:string;revisionId:string;data:any;actorId?:string|null;automatedRecovery?:boolean}){
 let key:string|null=null;
 try{
   const lead=editorialLeadMatch(input.data);
   const data=lead?{...input.data,facts:[lead,...input.data.facts.filter((f:any)=>f.id!==lead.id)]}:input.data;
   const spec=editorialArtworkSpec(data);
   const response=lead?renderEditorialCover(spec,await loadMatchPosterAssets(lead),lead):renderFactsportArtwork(spec);
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.byteLength>MAX_EDITORIAL_IMAGE_BYTES||!validImageSignature('image/png',bytes))throw new Error('invalid_generated_png');
   const dimensions=imageDimensions('image/png',bytes);
   if(!dimensions||dimensions.width!==1200||dimensions.height!==630)throw new Error('invalid_generated_dimensions');
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   const sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
   key='editorial/generated/'+crypto.randomUUID().replaceAll('-','');
   const objectKey=key;
   await factsportMediaBucket().put(objectKey,bytes.buffer as ArrayBuffer,{httpMetadata:{contentType:'image/png',cacheControl:'private, no-store'},customMetadata:{sha256,renderer:ARTWORK_VERSION}});
   const saved=await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
     const article=await tx`SELECT id,origin,status,review_status FROM public.editorial_articles WHERE id=${input.articleId}::uuid AND status<>'archived' FOR UPDATE`;
     if(!article.length)return null;
     if(input.automatedRecovery&&(article[0].origin!=='automated'||article[0].status!=='draft'||article[0].review_status!=='pending'))return null;
     const revision=await tx`SELECT id,workflow_status FROM public.editorial_article_revisions WHERE article_id=${input.articleId}::uuid ORDER BY revision_number DESC LIMIT 1 FOR UPDATE`;
     if(String(revision[0]?.id)!==input.revisionId||revision[0]?.workflow_status!=='draft')return null;
     const existing=await tx`SELECT media_id,remove_media FROM public.editorial_article_revision_media WHERE revision_id=${input.revisionId}::uuid AND placement='hero' AND position=0 FOR UPDATE`;
     // Never replace human artwork or undo an explicit removal.
     if(existing.length)return null;
     const rows=await tx`INSERT INTO public.media_assets(object_key,media_kind,content_type,byte_size,sha256,width,height,alt_text,rights_status,rights_reference,is_public,uploaded_by)
       VALUES(${objectKey},'image','image/png',${bytes.byteLength},${sha256},1200,630,${spec.altText},'pending',${ARTWORK_VERSION},false,${input.actorId??null}::uuid)
       RETURNING id::text AS id`;
     const assetId=String(rows[0].id);
     await tx`INSERT INTO public.editorial_article_revision_media(revision_id,placement,position,media_id,remove_media,updated_at)
       VALUES(${input.revisionId}::uuid,'hero',0,${assetId}::uuid,false,now())`;
     await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
       VALUES(${input.actorId??null}::uuid,'media_uploaded',${input.articleId}::uuid,${input.revisionId}::uuid,${JSON.stringify({assetId,renderer:ARTWORK_VERSION,generated:true,rightsStatus:'pending',sha256})}::text::jsonb)`;
     return assetId;
   }));
   if(!saved){try{await factsportMediaBucket().delete(objectKey)}catch{console.error('Unused generated cover requires cleanup');}return {status:'existing_or_changed' as const};}
   return {status:'pending_review' as const,assetId:saved};
 }catch{
   // A database response can fail after commit. Never remove an object that
   // may now be attached; only definite unused objects are deleted above.
   console.error('Original generated cover unavailable',key?'object_may_require_reconciliation':'render_or_storage_failed');
   return {status:'unavailable' as const};
 }
}
