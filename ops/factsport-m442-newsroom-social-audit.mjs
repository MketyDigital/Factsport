// M442: aggregate-only production evidence; no writes, AI, sends or draft content.
import postgres from 'postgres';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const safe=e=>/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null;
async function inspect(binding,role,capability,fn){
 const sql=postgres(binding.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:20,idle_timeout:5});
 try{return await sql.begin(async tx=>{
  await tx`SET TRANSACTION READ ONLY`;
  await tx`SET LOCAL statement_timeout='20s'`;
  const [identity]=await tx`SELECT current_database() AS db,current_user AS role,pg_has_role(current_user,${capability},'USAGE') AS permitted,current_setting('transaction_read_only')='on' AS read_only`;
  if(identity.db!=='factsport_v2'||(role&&identity.role!==role)||!identity.permitted||!identity.read_only)throw Error('identity');
  return {identityVerified:true,...await fn(tx)};
 });}finally{await sql.end({timeout:1}).catch(()=>{});}
}
export default {async fetch(request,env){
 if(request.method!=='POST'||new URL(request.url).pathname!=='/diagnose'||!env.PROBE_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.PROBE_TOKEN)return reply({ok:false},404);
 const result={ok:false,readOnly:true,writes:0,generatedAt:new Date().toISOString(),errors:[]};
 const run=async(name,binding,role,capability,fn)=>{try{result[name]=await inspect(binding,role,capability,fn);}catch(e){result.errors.push({phase:name,sqlState:safe(e),kind:e?.message==='identity'?'identity':'read_failed'});}};
 await run('editorial',env.EDITORIAL,'factsport_v2_editorial_app','factsport_v2_editorial_writer',async tx=>{
  const states=await tx`SELECT origin,status,review_status,count(*)::int AS count,
   count(*) FILTER(WHERE btrim(body_markdown)='')::int AS missing_body,
   count(*) FILTER(WHERE origin='imported' AND original_created_at IS NULL)::int AS missing_original_date,
   count(*) FILTER(WHERE origin='imported' AND status='published' AND published_at IS DISTINCT FROM original_created_at)::int AS incorrect_archive_date
   FROM public.editorial_articles GROUP BY 1,2,3 ORDER BY 1,2,3`;
  const generation=await tx`SELECT task,CASE WHEN subject_key ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}(-retry1)?$' THEN 'daily' ELSE 'other' END AS scope,
   status,CASE WHEN error_code ~ '^[a-zA-Z0-9_.-]{1,64}$' THEN error_code ELSE NULL END AS error_code,
   count(*)::int AS count,max(created_at)::text AS last_created,max(updated_at)::text AS last_updated,
   count(*) FILTER(WHERE article_id IS NOT NULL)::int AS linked,
   count(*) FILTER(WHERE source_snapshot->>'automaticReleasePolicy'='factsport-daily-auto-release-v1')::int AS auto_policy
   FROM public.media_ai_generation_runs WHERE created_at>=now()-interval '14 days' OR status IN ('generating','needs_reconciliation')
   GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`;
  const daily=await tx`SELECT g.task,substring(g.subject_key from 7 for 10) AS day,g.status AS generation_status,
   a.status AS article_status,a.review_status,a.automatic_review_pending,
   (a.automatic_release_at IS NOT NULL) AS auto_released,
   (a.published_at IS NOT NULL AND a.published_at=COALESCE(a.original_created_at,a.created_at)) AS original_date_preserved,
   (g.source_snapshot->>'automaticReleasePolicy'='factsport-daily-auto-release-v1') AS auto_policy,
   jsonb_array_length(g.claim_source_refs)>0 AS has_claims,
   EXISTS(SELECT 1 FROM public.editorial_article_revision_media rm WHERE rm.revision_id=g.revision_id AND rm.placement='hero' AND rm.media_id IS NOT NULL AND NOT rm.remove_media) AS has_revision_cover,
   (SELECT count(*)::int FROM public.media_social_publications p WHERE p.article_id=a.id AND p.auto_article_kind IS NOT NULL) AS social_count
   FROM public.media_ai_generation_runs g LEFT JOIN public.editorial_articles a ON a.id=g.article_id
   WHERE g.subject_key ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}(-retry1)?$' AND g.created_at>=now()-interval '14 days' ORDER BY day DESC,g.task LIMIT 40`;
  const artwork=await tx`SELECT slot,count(*)::int AS references,
   count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.media_assets m WHERE m.object_key LIKE 'editorial/legacy/'||replace(a.id::text,'-','')||'/'||slot||'/%'))::int AS stored,
   count(*) FILTER(WHERE slot='hero' AND EXISTS(SELECT 1 FROM public.editorial_article_revision_media m WHERE m.revision_id=r.id AND m.placement='hero' AND m.media_id IS NOT NULL AND NOT m.remove_media))::int AS latest_hero_attached
   FROM public.editorial_articles a CROSS JOIN (VALUES('hero','image_url'),('team_1','team_1_logo'),('team_2','team_2_logo')) s(slot,field)
   LEFT JOIN LATERAL(SELECT id FROM public.editorial_article_revisions WHERE article_id=a.id ORDER BY revision_number DESC LIMIT 1) r ON true
   WHERE a.origin='imported' AND a.status<>'archived' AND NULLIF(btrim(a.legacy_media_references->>field),'') IS NOT NULL GROUP BY slot ORDER BY slot`;
  const routes=await tx`SELECT r.kind,c.channel_key,c.provider,c.is_enabled AS channel_enabled,r.is_enabled AS route_enabled,r.include_cover,c.supports_media
   FROM public.media_social_article_routes r JOIN public.media_social_channels c ON c.id=r.channel_id
   WHERE c.surface_scope='public_media' AND (r.is_enabled OR c.is_enabled) ORDER BY 1,2`;
  const xRoutes=await tx`SELECT r.event_key,c.channel_key,c.is_enabled AS channel_enabled,r.is_enabled AS route_enabled,c.supports_media
   FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.channel_key IN ('buf_x1','buf_x2') ORDER BY 1,2`;
  const [automation]=await tx`SELECT is_enabled,images_enabled FROM public.media_social_automation_settings WHERE singleton_id=1`;
  const [eligible]=await tx`SELECT count(*)::int AS count FROM public.public_automatic_daily_social_release`;
  // Aggregate fixture inventory distinguishes an empty matchday from scope/status exclusions.
  const fixtures=await tx`SELECT ((match_date AT TIME ZONE 'Africa/Lagos')::date)::text AS day,league,status,
   count(*)::int AS count,
   count(*) FILTER(WHERE final_result_provider IN ('espn','football-data') AND final_result_verified_at IS NOT NULL AND home_score IS NOT NULL AND away_score IS NOT NULL)::int AS verified_scores
   FROM public.matches
   WHERE match_date>=((now() AT TIME ZONE 'Africa/Lagos')::date-3)::timestamp AT TIME ZONE 'Africa/Lagos'
     AND match_date<((now() AT TIME ZONE 'Africa/Lagos')::date+3)::timestamp AT TIME ZONE 'Africa/Lagos'
   GROUP BY 1,2,3 ORDER BY 1,2,3`;
  return {states,generation,daily,artwork,routes,xRoutes,automation,eligible,fixtures};
 });
 await run('dispatcher',env.DISPATCHER,'factsport_v2_social_dispatcher_app','factsport_v2_social_dispatcher',async tx=>{
  const articles=await tx`SELECT p.auto_article_kind AS kind,c.channel_key,c.provider,p.status,
   CASE WHEN p.last_error_code ~ '^[a-zA-Z0-9_.-]{1,64}$' THEN p.last_error_code ELSE NULL END AS error_code,
   o.status AS outbox_status,count(*)::int AS count,
   count(*) FILTER(WHERE p.provider_post_id IS NOT NULL)::int AS provider_id_count,
   count(*) FILTER(WHERE cardinality(p.media_asset_ids)>0)::int AS with_media,
   max(p.updated_at)::text AS last_updated
   FROM public.media_social_publications p JOIN public.media_social_channels c ON c.id=p.channel_id
   LEFT JOIN public.media_social_outbox o ON o.publication_id=p.id
   WHERE p.auto_article_kind IS NOT NULL AND c.surface_scope='public_media' GROUP BY 1,2,3,4,5,6 ORDER BY 1,2,4`;
  const xDeliveries=await tx`SELECT e.event_type,c.channel_key,d.status,
   CASE WHEN d.last_error_code ~ '^[a-zA-Z0-9_.-]{1,64}$' THEN d.last_error_code ELSE NULL END AS error_code,
   count(*)::int AS count,
   count(*) FILTER(WHERE d.content_snapshot->>'contentText' ~ '#[[:alnum:]_]+')::int AS with_hashtags,
   count(*) FILTER(WHERE jsonb_typeof(d.content_snapshot->'artworkSpec')='object')::int AS with_artwork_spec,
   count(*) FILTER(WHERE d.provider_post_id IS NOT NULL)::int AS with_provider_id,
   count(*) FILTER(WHERE a.provider_response->>'artworkAttached'='true')::int AS confirmed_artwork,
   count(*) FILTER(WHERE a.provider_response->>'artworkAttached'='false')::int AS confirmed_no_artwork,
   max(d.updated_at)::text AS last_updated
   FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id JOIN public.media_social_channels c ON c.id=d.channel_id
   LEFT JOIN LATERAL(SELECT provider_response FROM public.media_social_match_delivery_attempts WHERE delivery_id=d.id ORDER BY attempt_number DESC LIMIT 1) a ON true
   WHERE c.channel_key IN ('buf_x1','buf_x2') AND c.surface_scope='public_media' AND e.detected_at>=now()-interval '7 days'
   AND COALESCE(a.provider_response->>'stagingCanary','false')<>'true'
   GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`;
  return {articles,xDeliveries};
 });
 await run('reader',env.READER,null,'factsport_v2_reader',async tx=>{
  const states=await tx`SELECT origin,count(*)::int AS count,
   count(*) FILTER(WHERE hero_media_key IS NOT NULL)::int AS with_cover,
   count(*) FILTER(WHERE 'Match analysis'=ANY(tags) AND published_at>=now()-interval '7 days')::int AS recent_analysis,
   count(*) FILTER(WHERE slug ~ '^(morning-football-preview|evening-football-roundup)-[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND published_at>=now()-interval '48 hours')::int AS recent_briefings
   FROM public.public_editorial_articles GROUP BY origin ORDER BY origin`;
  return {states};
 });
 result.ok=result.errors.length===0&&['editorial','dispatcher','reader'].every(k=>result[k]?.identityVerified);
 return reply(result,result.ok?200:409);
}};
