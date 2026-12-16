// Temporary authenticated diagnostic. All database transactions are read-only.
// Never emit draft titles, slugs, bodies, actor IDs, credentials, or private sources.
import postgres from 'postgres';
import {rehearsePublication} from './factsport-news-publication-probe.generated.ts';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const connect=b=>postgres(b.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:10,idle_timeout:5});
const code=e=>/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null;
export default {
 async fetch(request,env){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/diagnose'||!env.PROBE_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.PROBE_TOKEN)return new Response('Not found',{status:404});
  let editorial,reader;
  const receipt={ok:false,readOnly:true,writes:0,writer:null,reader:null,errors:[]};
  try{
   editorial=connect(env.EDITORIAL);
   receipt.writer=await editorial.begin(async tx=>{
    await tx`SET TRANSACTION READ ONLY`;
    await tx`SET LOCAL statement_timeout='15s'`;
    const [identity]=await tx`SELECT current_database() AS db,current_user AS role,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS permitted`;
    if(identity.db!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||!identity.permitted)throw Error('writer_identity');
    const states=await tx`
     SELECT a.origin,a.status,a.review_status,COALESCE(r.workflow_status,'none') AS latest_revision,
       count(*)::integer AS count,
       count(*) FILTER(WHERE btrim(a.body_markdown)='')::integer AS missing_body,
       count(*) FILTER(WHERE a.origin='imported' AND a.original_created_at IS NULL)::integer AS missing_original_date,
       count(*) FILTER(WHERE a.origin='imported' AND a.published_at IS DISTINCT FROM a.original_created_at AND a.status='published')::integer AS incorrect_archive_date,
       count(*) FILTER(WHERE a.status='published' AND (a.published_at IS NULL OR a.published_at>now() OR a.reviewed_by IS NULL OR a.reviewed_at IS NULL))::integer AS invalid_publication,
       count(*) FILTER(WHERE r.id IS NOT NULL AND jsonb_typeof(r.snapshot) IS DISTINCT FROM 'object')::integer AS invalid_snapshot,
       count(*) FILTER(WHERE r.workflow_status='approved' AND r.reviewed_by IS NULL)::integer AS missing_reviewer
     FROM public.editorial_articles a
     LEFT JOIN LATERAL(SELECT id,workflow_status,snapshot,reviewed_by FROM public.editorial_article_revisions WHERE article_id=a.id ORDER BY revision_number DESC LIMIT 1) r ON true
     GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`;
    const expected=await tx`SELECT count(*)::integer AS published,
      count(*) FILTER (WHERE origin='imported')::integer AS legacy,
      count(*) FILTER (WHERE NOT(origin='automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})?$'))::integer AS general_feed
      FROM public.editorial_articles WHERE status='published' AND review_status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND published_at<=now()`;
    const recent=await tx`SELECT action,count(*)::integer AS count,max(created_at)::text AS last_at FROM public.media_editorial_audit_events WHERE action IN ('review_approved','published','archived') AND created_at>=now()-interval '7 days' GROUP BY action ORDER BY action`;
    const [media]=await tx`
     SELECT count(*)::int AS imported,
       count(*) FILTER(WHERE NULLIF(btrim(a.legacy_media_references->>'image_url'),'') IS NOT NULL)::int AS original_cover_reference,
       count(*) FILTER(WHERE NULLIF(btrim(a.legacy_media_references->>'team_1_logo'),'') IS NOT NULL OR NULLIF(btrim(a.legacy_media_references->>'team_2_logo'),'') IS NOT NULL)::int AS original_team_mark_reference,
       count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.editorial_article_revision_media m JOIN public.editorial_article_revisions r ON r.id=m.revision_id WHERE r.article_id=a.id AND m.placement='hero' AND m.media_id IS NOT NULL AND NOT m.remove_media))::int AS attached_cover,
       count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.editorial_article_media m WHERE m.article_id=a.id AND m.placement='hero'))::int AS released_cover
     FROM public.editorial_articles a WHERE a.origin='imported'`;
    const [grants]=await tx`SELECT
      has_table_privilege(current_user,'public.editorial_article_media','DELETE') AS article_media_delete,
      has_table_privilege(current_user,'public.editorial_article_team_media','DELETE') AS team_media_delete,
      has_table_privilege(current_user,'public.editorial_article_videos','DELETE') AS video_delete,
      has_column_privilege(current_user,'public.media_assets','is_public','UPDATE') AS image_public_update`;
    const hosts=await tx`SELECT CASE WHEN url ~* '^https?://[a-z0-9.-]+(/|$)' THEN lower(substring(url from '^https?://([a-zA-Z0-9.-]+)')) ELSE 'other_or_relative' END AS host,count(*)::int AS count FROM (
      SELECT legacy_media_references->>'image_url' AS url FROM public.editorial_articles WHERE origin='imported'
    ) x WHERE NULLIF(btrim(url),'') IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 20`;
    return {identityVerified:true,states,expected:expected[0],recent,media,grants,hosts};
   });
   // Replay exactly the current application action for previously approved
   // revisions only. All transactions are forcibly rolled back, no external
   // dispatch functions are called, and no private content is returned.
   const approved=await editorial`SELECT a.id::text AS article_id,a.origin,r.id::text AS revision_id,r.reviewed_by::text AS actor_id
    FROM public.editorial_articles a JOIN LATERAL (SELECT id,reviewed_by,workflow_status FROM public.editorial_article_revisions WHERE article_id=a.id ORDER BY revision_number DESC LIMIT 1) r ON true
    WHERE a.status<>'archived' AND r.workflow_status='approved' AND r.reviewed_by IS NOT NULL ORDER BY a.updated_at DESC LIMIT 6`;
   receipt.publicationRehearsals=[];
   for(const row of approved){
    receipt.publicationRehearsals.push({origin:row.origin,...await rehearsePublication(editorial,row)});
   }
  }catch(e){receipt.errors.push({phase:'editorial',sqlState:code(e),kind:e?.message==='writer_identity'?'identity':'read_failed'});}
  finally{if(editorial)await editorial.end({timeout:1}).catch(()=>{});}
  try{
   reader=connect(env.READER);
   receipt.reader=await reader.begin(async tx=>{
    await tx`SET TRANSACTION READ ONLY`;
    await tx`SET LOCAL statement_timeout='15s'`;
    const [identity]=await tx`SELECT current_database() AS db,pg_has_role(current_user,'factsport_v2_reader','USAGE') AS permitted`;
    if(identity.db!=='factsport_v2'||!identity.permitted)throw Error('reader_identity');
    const states=await tx`SELECT origin,count(*)::integer AS count FROM public.public_editorial_articles GROUP BY origin ORDER BY origin`;
    const [counts]=await tx`SELECT count(*)::integer AS published,count(*) FILTER(WHERE origin='imported')::integer AS legacy,
      count(*) FILTER(WHERE NOT(origin='automated' AND slug ~ '^ai-match-(preview|analysis)-[0-9a-f]{20}([0-9a-f]{12})?$'))::integer AS general_feed FROM public.public_editorial_articles`;
    const rows=await tx`SELECT slug,origin,published_at::text,original_created_at::text,hero_media_key IS NOT NULL AS has_cover,
     char_length(body_markdown)>0 AS has_body FROM public.public_editorial_articles
     ORDER BY published_at DESC,id DESC LIMIT 3`;
    // Exercise the same selected column projection as the public list/detail adapter.
    await tx`SELECT id,slug,title,excerpt,body_markdown,category,to_jsonb(tags),is_headline,is_breaking,author_display_name,published_at,created_at,updated_at,canonical_url,hero_media_key,hero_media_content_type,hero_media_alt_text,hero_media_attribution,origin,seo_title,seo_description,original_created_at,last_verified_at,team_1_name,team_2_name,team_1_logo_key,team_2_logo_key FROM public.public_editorial_articles LIMIT 1`;
    return {identityVerified:true,states,counts,publicSamples:rows};
   });
  }catch(e){receipt.errors.push({phase:'public_reader',sqlState:code(e),kind:e?.message==='reader_identity'?'identity':'read_failed'});}
  finally{if(reader)await reader.end({timeout:1}).catch(()=>{});}
  receipt.ok=receipt.errors.length===0&&receipt.writer?.identityVerified===true&&receipt.reader?.identityVerified===true;
  return reply(receipt,receipt.ok?200:409);
 }
};
