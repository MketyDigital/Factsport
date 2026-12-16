import postgres from 'postgres';
import {legacyArtworkUrl,legacyKey,slots} from '../lib/media/legacy-artwork-recovery.mjs';
import {imageDimensions,validImageSignature,EDITORIAL_IMAGE_MIME_TYPES,MAX_EDITORIAL_IMAGE_BYTES} from '../lib/media/image-inspection.ts';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const idValid=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'');
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(req.method!=='POST'||!env.PROBE_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.PROBE_TOKEN)return reply({ok:false},404);
 let sql;
 try{
  sql=postgres(env.EDITORIAL.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:10,idle_timeout:5});
  const [identity]=await sql`SELECT current_database() AS db,current_user AS role,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS permitted`;
  if(identity.db!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||!identity.permitted)return reply({ok:false,error:'identity'},409);
  if(url.pathname==='/inventory'){
   const rows=await sql`SELECT id::text,legacy_media_references::text AS refs FROM public.editorial_articles WHERE origin='imported' AND status<>'archived' ORDER BY id LIMIT 101`;
   if(rows.length>100)return reply({ok:false,error:'inventory_bound'},409);
   const entries=[];let unsupported=0;
   for(const row of rows){const refs=JSON.parse(row.refs);for(const [slot,field] of Object.entries(slots)){const original=refs[field];if(typeof original!=='string'||!original.trim())continue;const source=legacyArtworkUrl(original,slot);if(source)entries.push({id:row.id,slot,source});else unsupported++;}}
   return reply({ok:true,articles:rows.length,entries,unsupported});
  }
  if(url.pathname!=='/restore'||url.searchParams.get('apply')!=='1')return reply({ok:false},404);
  const id=url.searchParams.get('id'),slot=url.searchParams.get('slot'),type=req.headers.get('content-type')||'';
  if(!idValid(id)||!Object.hasOwn(slots,slot)||!EDITORIAL_IMAGE_MIME_TYPES.has(type))return reply({ok:false,error:'input'},400);
  const length=Number(req.headers.get('content-length')||0);
  if(!Number.isSafeInteger(length)||length<1||length>MAX_EDITORIAL_IMAGE_BYTES)return reply({ok:false,error:'length'},400);
  const bytes=new Uint8Array(await req.arrayBuffer());
  if(bytes.length!==length||!validImageSignature(type,bytes))return reply({ok:false,error:'image'},400);
  const dims=imageDimensions(type,bytes);
  if(!dims)return reply({ok:false,error:'dimensions'},400);
  const sha=await digest(bytes),key=legacyKey(id,slot,sha);
  const result=await sql.begin(async tx=>{
   await tx`SET LOCAL lock_timeout='3s'`;
   const [article]=await tx`SELECT id,legacy_media_references::text AS refs,status FROM public.editorial_articles WHERE id=${id}::uuid AND origin='imported' AND status<>'archived' FOR UPDATE`;
   if(!article)return {ok:false,error:'article_changed'};
   const source=legacyArtworkUrl(JSON.parse(article.refs)[slots[slot]],slot);
   if(!source||await digest(new TextEncoder().encode(source))!==req.headers.get('x-source-sha256'))return {ok:false,error:'reference_changed'};
   const [prior]=await tx`SELECT id,sha256,source_url FROM public.media_assets WHERE object_key=${key}`;
   if(prior){
    if(String(prior.sha256).trim()!==sha||prior.source_url!==source||!await env.MEDIA.head(key))return {ok:false,error:'existing_asset_mismatch'};
    return {ok:true,existing:true,attached:false};
   }
   const [revision]=await tx`SELECT id,workflow_status FROM public.editorial_article_revisions WHERE article_id=${id}::uuid ORDER BY revision_number DESC LIMIT 1 FOR UPDATE`;
   await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type,cacheControl:'private, no-store'},customMetadata:{sha256:sha,origin:'legacy-archive',slot}});
   const [asset]=await tx`INSERT INTO public.media_assets(object_key,media_kind,content_type,byte_size,sha256,width,height,source_url,rights_status,is_public)
     VALUES(${key},'image',${type},${bytes.length},${sha},${dims.width},${dims.height},${source},'pending',false) RETURNING id`;
   let attached=false;
   if(slot==='hero'&&revision?.workflow_status==='draft'&&article.status==='draft'){
    const rows=await tx`INSERT INTO public.editorial_article_revision_media(revision_id,placement,position,media_id,remove_media)
     VALUES(${revision.id}::uuid,'hero',0,${asset.id}::uuid,false) ON CONFLICT(revision_id,placement,position) DO NOTHING RETURNING media_id`;
    attached=rows.length===1;
   }
   await tx`INSERT INTO public.media_editorial_audit_events(action,article_id,revision_id,details)
     VALUES('media_uploaded',${id}::uuid,${revision?.id||null}::uuid,${JSON.stringify({assetId:asset.id,origin:'legacy_archive',slot,sha256:sha,rightsStatus:'pending',attached})}::text::jsonb)`;
   return {ok:true,existing:false,attached};
  });
  return reply(result,result.ok?200:409);
 }catch(e){return reply({ok:false,error:'restore_failed',sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null},503);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
