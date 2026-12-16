import postgres from 'postgres';
import {uuid,digest,body,selectAuditedCandidates,archiveFields,archiveCounts} from './cohort.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>Response.json(body,{status,headers});
async function authorized(request,env){
 const token=String(env.IMPORT_TOKEN||''),supplied=request.headers.get('authorization')||'';
 if(!/^[a-f0-9]{64}$/.test(token)||!/^Bearer [a-f0-9]{64}$/.test(supplied))return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([token,supplied.slice(7)].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(a)[i]^new Uint8Array(b)[i];
 return diff===0;
}
export default {async fetch(request,env){
 if(request.method!=='POST'||new URL(request.url).pathname!=='/import'||!(await authorized(request,env)))return new Response('Not found',{status:404,headers});
 if(!env.EDITORIAL?.connectionString)return json({ok:false,error:'editorial_binding'},503);
 const sql=postgres(env.EDITORIAL.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
 let phase='identity';
 try{
  const [id]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_editorial_app' AND pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)) AS ok`;
  if(!id?.ok)throw Error('destination_identity');
  const admins=await sql`SELECT DISTINCT user_id FROM public.media_editorial_memberships WHERE role_key='media_admin' AND revoked_at IS NULL ORDER BY user_id`;
  const requested=String(env.IMPORT_ACTOR||'');
  if(requested&&(!uuid.test(requested)||!admins.some(a=>a.user_id===requested)))throw Error('admin_not_active');
  if(!requested&&admins.length!==1)throw Error('specify_active_media_admin_uuid');
  const actor=requested||admins[0].user_id;
  if(new URL(request.url).searchParams.get('probe')==='1')return json({ok:true,readinessOnly:true,destinationVerified:true,adminVerified:true,writes:0});
  phase='payload';
  const text=await request.text();if(text.length>8000000)throw Error('payload_bound');
  const payload=JSON.parse(text);
  const rows=selectAuditedCandidates(payload.rows);
  if(JSON.stringify(rows.map(digest))!==JSON.stringify(payload.hashes))throw Error('payload_hash');
  const verified=rows.map(row=>({row,evidence:null}));
  phase='transaction';
  const report=await sql.begin(async tx=>{
   const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_editorial_app' AND pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)) AS ok`;
   if(!identity?.ok)throw Error('Destination identity refused');
   const [admin]=await tx`SELECT EXISTS(SELECT 1 FROM public.media_editorial_memberships WHERE user_id=${actor}::uuid AND role_key='media_admin' AND revoked_at IS NULL) AS ok`;
   if(!admin?.ok)throw Error('Media administrator not authorized');
   let inserted=0,existing=0;
   for(const {row:r,evidence} of verified){
    const fields=archiveFields(r);
    const snapshot={title:fields.title,slug:fields.slug,excerpt:null,body_markdown:fields.body,category:String(r.category||'Football').slice(0,80),team_1_name:null,team_2_name:null,tags:[],seo_title:null,seo_description:null,canonical_url:null,author_display_name:fields.author,is_headline:false,is_breaking:false};
    const prior=await tx`SELECT id,origin,legacy_media_references::text AS provenance FROM public.editorial_articles WHERE id=${r.id}::uuid OR slug=${fields.slug} OR slug=${r.slug} FOR UPDATE`;
    if(prior.length){
     if(prior.length===1&&prior[0].id===r.id&&prior[0].origin==='imported'&&JSON.parse(prior[0].provenance||'{}').sourceHash===digest(r)){existing++;continue;}
     throw Error('Conflicting existing article; no overwrite allowed');
    }
    const provenance={legacyNewsId:r.id,sourceHash:digest(r),legacySlug:r.slug,legacyTitle:r.title,legacyAuthor:r.author??null,legacyCategory:r.category??null,archiveReview:{slugAdjusted:fields.slugAdjusted,titleAdjusted:fields.titleAdjusted,authorAdjusted:fields.authorAdjusted,needsBodyReview:fields.needsBodyReview},image_url:r.image_url??null,team_1_logo:r.team_1_logo??null,team_2_logo:r.team_2_logo??null,original_source_id:r.original_source_id??null,legacyHeadline:!!r.is_headline,legacyBreaking:!!r.is_breaking,provenanceStatus:'unverified_candidate',cohort:'MEDIA-001-2026-10-30'};
    const created=await tx`
     INSERT INTO public.editorial_articles(id,slug,title,body_markdown,category,author_display_name,is_headline,is_breaking,status,review_status,origin,created_by,updated_by,original_created_at,created_at,legacy_body,legacy_content,legacy_media_references)
     VALUES(${r.id}::uuid,${fields.slug},${fields.title},${snapshot.body_markdown},${snapshot.category},${snapshot.author_display_name},${snapshot.is_headline},${snapshot.is_breaking},'draft','pending','imported',${actor}::uuid,${actor}::uuid,${r.created_at}::timestamptz,${r.created_at}::timestamptz,${r.body??null},${r.content??null},${JSON.stringify(provenance)}::text::jsonb) RETURNING id`;
    const revision=await tx`INSERT INTO public.editorial_article_revisions(article_id,revision_number,snapshot,changed_by,change_note,workflow_status)
      VALUES(${created[0].id}::uuid,1,${JSON.stringify(snapshot)}::text::jsonb,${actor}::uuid,'Legacy editorial candidate preserved privately; provenance unverified','draft') RETURNING id`;
    await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
      VALUES(${actor}::uuid,'draft_saved',${created[0].id}::uuid,${revision[0].id}::uuid,${JSON.stringify({origin:'imported',legacyNewsId:r.id})}::text::jsonb)`;
    inserted++;
   }
   if(inserted+existing!==42)throw Error('cohort_reconciliation');
   return {ok:true,inserted,existing,total:42,published:0,socialMessages:0,...archiveCounts(rows)};
  });

  return json(report);
 }catch(e){return json({ok:false,phase,error:['destination_identity','specify_active_media_admin_uuid','admin_not_active','audit_cohort_mismatch','candidate_validation','archive_slug_conflict','payload_hash','payload_bound','cohort_reconciliation'].includes(e?.message)?e.message:'private_import_failed',sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null,constraint:/^[a-z][a-z0-9_]{0,100}$/.test(e?.constraint_name||'')?e.constraint_name:null},409);}
 finally{await sql.end({timeout:1}).catch(()=>{});}
}};
