import postgres from 'postgres';
import {canPublishEditorialRevision} from '../lib/media/editorial-release-policy.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const ROLLBACK=Symbol('rollback');
export default {
 async fetch(request,env){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/__internal/editorial-draft-diagnose'||!env.FACTSPORT_PREVIEW_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.FACTSPORT_PREVIEW_TOKEN)return new Response('Not found',{status:404});
  let sql,stage='identity',oldArrayError=null,legacyJsonType=null;const ids=[];
  try{
   sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:true,fetch_types:false,connect_timeout:10,idle_timeout:5});
   const [identity]=await sql`SELECT current_database() AS database,current_user AS role,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS writer_member`;
   if(identity.database!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||!identity.writer_member)return reply({ok:false,stage,error:'wrong_identity'},409);
   const [actor]=await sql`SELECT user_id FROM public.media_editorial_memberships WHERE role_key='media_admin' AND revoked_at IS NULL LIMIT 1`;
   if(!actor)return reply({ok:false,stage,error:'no_active_admin'},409);
   stage='legacy_bindings';
   try{await sql`SELECT ${['Football','Premier League']}::text[] AS tags`;}catch(e){oldArrayError=/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:'other';}
   const [shape]=await sql`SELECT jsonb_typeof(${JSON.stringify({title:'probe'})}::jsonb) AS kind`;
   legacyJsonType=shape.kind;
   const marker='ci-draft-'+crypto.randomUUID();
   let verifiedManualRelease=false,verifiedAutomatedApproval=false;
   try{
    await sql.begin(async tx=>{
      await tx`SET LOCAL lock_timeout='2s'`;
      await tx`SET LOCAL statement_timeout='8s'`;
      for(const [index,tags] of [[],['Football','Premier League','Comma, quoted "value"','Back\\slash']].entries()){
       const slug=marker+'-'+index;
       const origin=index===0?'manual':'automated';
       const snapshot={title:'Private rollback-only newsroom probe',slug,excerpt:null,body_markdown:'Synthetic editorial database probe. Not a real article.',category:'Football',team_1_name:null,team_2_name:null,tags,seo_title:null,seo_description:null,canonical_url:null,author_display_name:'FactSport Desk',is_headline:false,is_breaking:false};
       stage='article_insert';
       const [article]=await tx`INSERT INTO public.editorial_articles(title,slug,excerpt,body_markdown,category,team_1_name,team_2_name,tags,seo_title,seo_description,canonical_url,author_display_name,is_headline,is_breaking,status,review_status,origin,created_by,updated_by)
       VALUES(${snapshot.title},${slug},NULL,${snapshot.body_markdown},'Football',NULL,NULL,ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::text::jsonb)),NULL,NULL,NULL,'FactSport Desk',false,false,'draft','pending',${origin},${index===0?actor.user_id:null}::uuid,${index===0?actor.user_id:null}::uuid) RETURNING id`;
       ids.push(article.id);
       stage='revision_insert';
       const [revision]=await tx`INSERT INTO public.editorial_article_revisions(article_id,revision_number,snapshot,changed_by,change_note,workflow_status)
       VALUES(${article.id}::uuid,1,${JSON.stringify(snapshot)}::text::jsonb,${index===0?actor.user_id:null}::uuid,'Editorial revision saved','draft') RETURNING id`;
       stage='audit_insert';
       await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
       VALUES(${actor.user_id}::uuid,'draft_saved',${article.id}::uuid,${revision.id}::uuid,${JSON.stringify({title:snapshot.title,slug})}::text::jsonb)`;
       stage='source_insert';
       await tx`INSERT INTO public.editorial_article_sources(article_id,revision_id,source_title,publisher,canonical_url,attribution_text)
       VALUES(${article.id}::uuid,${revision.id}::uuid,'Synthetic test source','CI only','https://example.invalid/source','Not real reporting')`;
       await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
       VALUES(${actor.user_id}::uuid,'source_added',${article.id}::uuid,${revision.id}::uuid,${JSON.stringify({sourceTitle:'Synthetic test source'})}::text::jsonb)`;
       stage='read_back';
       const [row]=await tx`SELECT to_jsonb(a.tags) AS tags,r.snapshot,a.status,a.review_status,a.canonical_url
         FROM public.editorial_articles a JOIN public.editorial_article_revisions r ON r.article_id=a.id WHERE a.id=${article.id}::uuid AND r.id=${revision.id}::uuid`;
       if(JSON.stringify(row.tags)!==JSON.stringify(tags)||JSON.stringify(row.snapshot.tags)!==JSON.stringify(tags)||row.status!=='draft'||row.review_status!=='pending'||row.canonical_url!==null)throw Error('read_back_mismatch');
       stage='edit_and_carry_source';
       await tx`UPDATE public.editorial_article_revisions SET workflow_status='superseded' WHERE id=${revision.id}::uuid`;
       const [next]=await tx`INSERT INTO public.editorial_article_revisions(article_id,revision_number,snapshot,changed_by,change_note,workflow_status) VALUES(${article.id}::uuid,2,${JSON.stringify(snapshot)}::text::jsonb,${actor.user_id}::uuid,'Editorial revision saved','draft') RETURNING id`;
       await tx`INSERT INTO public.editorial_article_sources(article_id,revision_id,source_title,publisher,canonical_url,attribution_text,rights_reference,accessed_at)
         SELECT article_id,${next.id}::uuid,source_title,publisher,canonical_url,attribution_text,rights_reference,accessed_at FROM public.editorial_article_sources WHERE revision_id=${revision.id}::uuid`;
       stage='submit_review';
       await tx`UPDATE public.editorial_article_revisions SET workflow_status='in_review',submitted_by=${actor.user_id}::uuid,submitted_at=now() WHERE id=${next.id}::uuid`;
       stage='submit_article';
       await tx`UPDATE public.editorial_articles SET status='in_review',review_status='pending' WHERE id=${article.id}::uuid`;
       stage='submit_audit';
       await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id) VALUES(${actor.user_id}::uuid,'submitted_for_review',${article.id}::uuid,${next.id}::uuid)`;
       stage='submit_readback';
       const [checked]=await tx`SELECT (SELECT count(*)::int FROM public.editorial_article_sources WHERE revision_id=${next.id}::uuid) AS sources,
         (SELECT count(*)::int FROM public.media_editorial_audit_events WHERE article_id=${article.id}::uuid) AS audits,
         (SELECT count(*)::int FROM public.editorial_articles WHERE id=${article.id}::uuid AND status='published') AS published`;
       if(checked.sources!==1||checked.audits!==3||checked.published!==0)throw Error('workflow_receipt_mismatch');
       stage='release_policy';
       if(canPublishEditorialRevision(origin,'in_review',false)!==(index===0))throw Error('release_policy_mismatch');
       // Same authenticated human may approve and release; for automated news
       // explicit approval must precede publication. Nothing is committed.
       stage='human_approval';
       await tx`UPDATE public.editorial_article_revisions SET workflow_status='approved',reviewed_by=${actor.user_id}::uuid,reviewed_at=now() WHERE id=${next.id}::uuid`;
       await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details) VALUES(${actor.user_id}::uuid,'review_approved',${article.id}::uuid,${next.id}::uuid,jsonb_build_object('humanReviewConfirmed',true))`;
       const [approved]=await tx`SELECT reviewed_by,workflow_status FROM public.editorial_article_revisions WHERE id=${next.id}::uuid`;
       if(!canPublishEditorialRevision(origin,approved.workflow_status,Boolean(approved.reviewed_by)))throw Error('approval_missing');
       stage='publish_in_rollback';
       await tx`UPDATE public.editorial_articles SET status='published',review_status='approved',reviewed_by=${actor.user_id}::uuid,reviewed_at=now(),published_at=now(),updated_by=${actor.user_id}::uuid WHERE id=${article.id}::uuid`;
       await tx`UPDATE public.editorial_article_revisions SET workflow_status='published',published_at=now(),public_media_policy_confirmed_by=${actor.user_id}::uuid,public_media_policy_confirmed_at=now(),public_media_policy_version='public-media-v1' WHERE id=${next.id}::uuid`;
       await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details) VALUES(${actor.user_id}::uuid,'published',${article.id}::uuid,${next.id}::uuid,jsonb_build_object('publicContentConfirmed',true))`;
       const [published]=await tx`SELECT a.status,r.workflow_status,r.reviewed_by=r.submitted_by AS same_human,r.public_media_policy_confirmed_by=r.reviewed_by AS policy_by_reviewer FROM public.editorial_articles a JOIN public.editorial_article_revisions r ON r.article_id=a.id WHERE a.id=${article.id}::uuid AND r.id=${next.id}::uuid`;
       if(published.status!=='published'||published.workflow_status!=='published'||!published.same_human||!published.policy_by_reviewer)throw Error('release_receipt_mismatch');
       if(index===0)verifiedManualRelease=true;else verifiedAutomatedApproval=true;
      }
      stage='rollback';throw ROLLBACK;
    });throw Error('unexpected_commit');
   }catch(e){if(e!==ROLLBACK)throw e;}
   const [after]=await sql`SELECT (SELECT count(*)::int FROM public.editorial_articles WHERE id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS articles,
    (SELECT count(*)::int FROM public.editorial_article_revisions WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS revisions,
    (SELECT count(*)::int FROM public.media_editorial_audit_events WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS audits,
    (SELECT count(*)::int FROM public.editorial_article_sources WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS sources`;
   const ok=Object.values(after).every(v=>v===0);
   return reply({ok,stage,rolledBack:ok,legacyArraySqlState:oldArrayError,legacyJsonType,verifiedDrafts:ids.length,verifiedManualRelease,verifiedAutomatedApproval,remaining:after},ok?200:503);
  }catch(e){return reply({ok:false,stage,legacyArraySqlState:oldArrayError,legacyJsonType,sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null},503);}
  finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
 }
};
