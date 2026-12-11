import postgres from 'postgres';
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
   try{
    await sql.begin(async tx=>{
      await tx`SET LOCAL lock_timeout='2s'`;
      await tx`SET LOCAL statement_timeout='8s'`;
      for(const [index,tags] of [[],['Football','Premier League','Comma, quoted "value"','Back\\slash']].entries()){
       const slug=marker+'-'+index;
       const snapshot={title:'Private rollback-only newsroom probe',slug,excerpt:null,body_markdown:'Synthetic editorial database probe. Not a real article.',category:'Football',team_1_name:null,team_2_name:null,tags,seo_title:null,seo_description:null,canonical_url:null,author_display_name:'FactSport Desk',is_headline:false,is_breaking:false};
       stage='article_insert';
       const [article]=await tx`INSERT INTO public.editorial_articles(title,slug,excerpt,body_markdown,category,team_1_name,team_2_name,tags,seo_title,seo_description,canonical_url,author_display_name,is_headline,is_breaking,status,review_status,origin,created_by,updated_by)
       VALUES(${snapshot.title},${slug},NULL,${snapshot.body_markdown},'Football',NULL,NULL,ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::text::jsonb)),NULL,NULL,NULL,'FactSport Desk',false,false,'draft','pending','manual',${actor.user_id}::uuid,${actor.user_id}::uuid) RETURNING id`;
       ids.push(article.id);
       stage='revision_insert';
       const [revision]=await tx`INSERT INTO public.editorial_article_revisions(article_id,revision_number,snapshot,changed_by,change_note,workflow_status)
       VALUES(${article.id}::uuid,1,${JSON.stringify(snapshot)}::text::jsonb,${actor.user_id}::uuid,'Editorial revision saved','draft') RETURNING id`;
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
      }
      stage='rollback';throw ROLLBACK;
    });throw Error('unexpected_commit');
   }catch(e){if(e!==ROLLBACK)throw e;}
   const [after]=await sql`SELECT (SELECT count(*)::int FROM public.editorial_articles WHERE id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS articles,
    (SELECT count(*)::int FROM public.editorial_article_revisions WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS revisions,
    (SELECT count(*)::int FROM public.media_editorial_audit_events WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS audits,
    (SELECT count(*)::int FROM public.editorial_article_sources WHERE article_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb) AS entries(value)))) AS sources`;
   const ok=Object.values(after).every(v=>v===0);
   return reply({ok,stage,rolledBack:ok,legacyArraySqlState:oldArrayError,legacyJsonType,verifiedDrafts:ids.length,remaining:after},ok?200:503);
  }catch(e){return reply({ok:false,stage,legacyArraySqlState:oldArrayError,legacyJsonType,sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null},503);}
  finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
 }
};
