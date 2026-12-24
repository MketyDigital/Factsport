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

 // Compare actual saved templates and immutable delivery captions, not provider IDs.
 const normalize=(v)=>String(v||'').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/gu,' ').replace(/#[\p{L}\p{N}_]+/gu,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
 await run('editorial',env.EDITORIAL,'factsport_v2_editorial_app','factsport_v2_editorial_writer',async tx=>{
  const rows=await tx`SELECT c.channel_key,c.provider,c.is_enabled AS channel_enabled,c.supports_media,r.event_key,r.is_enabled AS route_enabled,t.template_text
   FROM public.media_social_channels c LEFT JOIN public.media_social_event_routes r ON r.channel_id=c.id
   LEFT JOIN public.media_social_event_templates t ON t.channel_id=c.id AND t.event_key=r.event_key
   WHERE c.surface_scope='public_media' ORDER BY c.channel_key,r.event_key`;
  const channels=rows.map(({template_text,...r})=>({...r,hasTemplate:typeof template_text==='string'&&!!template_text.trim()}));
  const pairs=[];
  const active=rows.filter(r=>r.route_enabled);
  for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
   const a=active[i],b=active[j];
   if(a.event_key!==b.event_key||a.channel_key===b.channel_key)continue;
   const x=normalize(a.template_text),y=normalize(b.template_text);
   pairs.push({event:a.event_key,a:a.channel_key,b:b.channel_key,bothChannelsEnabled:a.channel_enabled&&b.channel_enabled,bothCustom:!!x&&!!y,sameTemplate:!!x&&x===y,bothFallback:!x&&!y});
  }
  const articleRoutes=await tx`SELECT c.channel_key,c.provider,c.is_enabled AS channel_enabled,r.kind,r.is_enabled AS route_enabled,r.include_cover FROM public.media_social_article_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' ORDER BY 1,4`;
  return {channels,pairs,articleRoutes};
 });
 await run('dispatcher',env.DISPATCHER,'factsport_v2_social_dispatcher_app','factsport_v2_social_dispatcher',async tx=>{
  const match=await tx`SELECT e.event_type,a.channel_key AS a,b.channel_key AS b,CASE WHEN e.detected_at >= '2026-12-22T19:56:05Z'::timestamptz THEN 'after_template_restoration' ELSE 'before_template_restoration' END AS period,count(*)::int AS paired,
   count(*) FILTER(WHERE d.content_snapshot->>'contentText'=f.content_snapshot->>'contentText')::int AS identical,
   count(*) FILTER(WHERE regexp_replace(lower(regexp_replace(regexp_replace(d.content_snapshot->>'contentText','https?://[^[:space:]]+','','g'),'#[[:alnum:]_]+','','g')),'[^[:alnum:]]','','g')=regexp_replace(lower(regexp_replace(regexp_replace(f.content_snapshot->>'contentText','https?://[^[:space:]]+','','g'),'#[[:alnum:]_]+','','g')),'[^[:alnum:]]','','g'))::int AS same_words,
   count(*) FILTER(WHERE d.status='completed' AND f.status='completed' AND d.provider_post_id IS NOT NULL AND f.provider_post_id IS NOT NULL)::int AS both_completed_with_provider_id,
   count(*) FILTER(WHERE d.status='completed' AND f.status='completed' AND d.provider_post_id IS NOT NULL AND f.provider_post_id IS NOT NULL AND d.content_snapshot->>'contentText'=f.content_snapshot->>'contentText')::int AS identical_completed_with_provider_id
   FROM public.media_social_match_deliveries d JOIN public.media_social_match_deliveries f ON f.event_id=d.event_id
   JOIN public.media_social_match_events e ON e.id=d.event_id JOIN public.media_social_channels a ON a.id=d.channel_id JOIN public.media_social_channels b ON b.id=f.channel_id
   WHERE a.channel_key<b.channel_key AND a.surface_scope='public_media' AND b.surface_scope='public_media' AND e.detected_at>=now()-interval '7 days' GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`;
  const articles=await tx`SELECT p.auto_article_kind AS kind,a.channel_key AS a,b.channel_key AS b,count(*)::int AS paired,
   count(*) FILTER(WHERE p.content_text=q.content_text)::int AS identical,
   count(*) FILTER(WHERE p.status='published' AND q.status='published')::int AS both_published,
   count(*) FILTER(WHERE p.status='published' AND q.status='published' AND p.content_text=q.content_text)::int AS identical_published
   FROM public.media_social_publications p JOIN public.media_social_publications q ON q.article_id=p.article_id AND q.article_revision_id=p.article_revision_id AND q.auto_article_kind=p.auto_article_kind
   JOIN public.media_social_channels a ON a.id=p.channel_id JOIN public.media_social_channels b ON b.id=q.channel_id
   WHERE a.channel_key<b.channel_key AND a.surface_scope='public_media' AND b.surface_scope='public_media' AND p.auto_article_kind IS NOT NULL AND p.created_at>=now()-interval '30 days' GROUP BY 1,2,3 ORDER BY 1,2,3`;
  return {match,articles};
 });
 result.ok=result.errors.length===0&&['editorial','dispatcher'].every(k=>result[k]?.identityVerified);
 return reply(result,result.ok?200:409);
}};
