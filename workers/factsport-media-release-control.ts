// One-run owner control: fixed operations only. No arbitrary SQL, provider
// requests, credentials in replies, or changes to routes or editorial content.
import postgres from 'postgres';
type Env={FACTSPORT_HYPERDRIVE:{connectionString:string};FACTSPORT_RELEASE_TOKEN?:string};
async function authorized(request:Request,env:Env){
 const expected=env.FACTSPORT_RELEASE_TOKEN||'',supplied=request.headers.get('Authorization')||'';
 if(!/^[a-f0-9]{64}$/.test(expected)||!/^Bearer [a-f0-9]{64}$/.test(supplied))return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([expected,supplied.slice(7)].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(request:Request,env:Env){
 if(request.method!=='POST'||new URL(request.url).pathname!=='/__internal/media-release-control'||!(await authorized(request,env)))return reply({ok:false},404);
 let action:string;
 try{const raw=await request.text();if(raw.length>128)throw Error();const input=JSON.parse(raw);if(Object.keys(input).length!==1||!['inspect','activate','pause'].includes(input.action))throw Error();action=input.action;}catch{return reply({ok:false,error:'invalid_command'},400);}
 const sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:false,connect_timeout:10,idle_timeout:5});
 try{return await sql.begin(async tx=>{
  const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='mketydbadmin' AS ok`;
  if(identity?.ok!==true)throw Error('identity');
  const [control]=await tx`SELECT capture_enabled,dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1 FOR UPDATE`;
  if(!control)throw Error('control');
  if(action==='pause'){
   await tx`UPDATE public.media_social_capture_control SET capture_enabled=false,dispatch_enabled=false WHERE singleton_id=1`;
   return reply({ok:true,action,captureEnabled:false,dispatchEnabled:false});
  }
  const [policy]=await tx`SELECT is_enabled,images_enabled,daily_fixtures_enabled,daily_results_enabled FROM public.media_social_automation_settings WHERE singleton_id=1`;
  const [routes]=await tx`SELECT
    count(*) FILTER (WHERE r.event_key NOT IN ('daily_fixtures','daily_results'))::int AS live_count,
    count(*) FILTER (WHERE r.event_key='daily_fixtures')::int AS fixtures_count,
    count(*) FILTER (WHERE r.event_key='daily_results')::int AS results_count
    FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id
    WHERE r.is_enabled AND c.is_enabled AND c.surface_scope='public_media' AND c.provider IN ('meta','telegram','buffer')`;
  const [articles]=await tx`SELECT
    count(*) FILTER (WHERE r.kind='morning_preview')::int AS morning_count,
    count(*) FILTER (WHERE r.kind='evening_roundup')::int AS evening_count
    FROM public.media_social_article_routes r JOIN public.media_social_channels c ON c.id=r.channel_id
    WHERE r.is_enabled AND c.is_enabled AND c.surface_scope='public_media' AND c.provider IN ('meta','telegram','buffer')`;
  const [channels]=await tx`SELECT
    count(*) FILTER (WHERE c.provider='make' OR c.surface_scope<>'public_media')::int AS unsupported_enabled,
    count(*) FILTER (WHERE c.provider IN ('meta','telegram'))::int AS direct_enabled,
    count(*) FILTER (WHERE c.provider IN ('meta','telegram') AND NOT EXISTS (
      SELECT 1 FROM public.media_social_publications p
      JOIN public.media_social_delivery_attempts a ON a.publication_id=p.id
      WHERE p.channel_id=c.id AND p.status='published' AND a.outcome='succeeded'
        AND a.provider_post_id IS NOT NULL AND a.provider_response->>'stagingCanary'='true'
        AND a.finished_at>now()-interval '7 days'
        AND (NOT c.supports_media OR cardinality(p.media_asset_ids)>0)
    ) AND NOT EXISTS (
      SELECT 1 FROM public.media_social_match_deliveries d
      JOIN public.media_social_match_delivery_attempts a ON a.delivery_id=d.id
      JOIN public.media_social_match_events e ON e.id=d.event_id
      WHERE d.channel_id=c.id AND d.status='completed' AND a.outcome='succeeded'
        AND e.event_type IN ('daily_fixtures','daily_results') AND a.provider_post_id IS NOT NULL
        AND a.provider_response->>'stagingCanary'='true' AND a.finished_at>now()-interval '7 days'
        AND (NOT c.supports_media OR jsonb_typeof(d.content_snapshot->'artworkSpec')='object')
    ))::int AS direct_without_canary
    FROM public.media_social_channels c WHERE c.is_enabled`;
  const [queue]=await tx`SELECT count(*) FILTER (WHERE o.status='processing')::int AS processing,
    count(*) FILTER (WHERE o.status IN ('pending','retry') AND p.auto_article_kind IS NULL AND p.scheduled_at<=now())::int AS due_manual
    FROM public.media_social_outbox o JOIN public.media_social_publications p ON p.id=o.publication_id`;
  const [matchQueue]=await tx`SELECT count(*) FILTER (WHERE status='processing')::int AS processing FROM public.media_social_match_deliveries`;
  const matchProcessing=matchQueue?.processing;
  const report={captureEnabled:control.capture_enabled===true,dispatchEnabled:control.dispatch_enabled===true,
    policy, routes,articles,channels,queue,matchProcessing};
  if(action==='inspect')return reply({ok:true,action,...report});
  if(control.capture_enabled!==false||control.dispatch_enabled!==false||policy?.is_enabled!==true||
     policy.daily_fixtures_enabled!==true||policy.daily_results_enabled!==true||
     !routes?.live_count||!routes.fixtures_count||!routes.results_count||!articles?.morning_count||!articles.evening_count||
     channels?.unsupported_enabled!==0||!channels.direct_enabled||channels.direct_without_canary!==0||
     queue?.processing!==0||queue.due_manual!==0||matchProcessing!==0)return reply({ok:false,error:'release_acceptance_incomplete',...report},409);
  await tx`UPDATE public.media_social_capture_control SET capture_enabled=true,dispatch_enabled=true WHERE singleton_id=1`;
  return reply({ok:true,action,...report,captureEnabled:true,dispatchEnabled:true});
 });}catch{return reply({ok:false,error:'release_control_unconfirmed'},503);}finally{try{await sql.end();}catch{}}
}};
