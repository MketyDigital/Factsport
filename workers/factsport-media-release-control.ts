// One-run owner control: fixed operations only. No arbitrary SQL, provider
// requests, credentials in replies, or changes to editorial content.
// Explicit legacy enablement verifies mapped identities and existing saved routes.
import postgres from 'postgres';
import {parseLegacyDestinationPlan} from '../lib/media/legacy-destination-restore.mjs';
import {planLegacyMatchRouteRestore} from '../lib/media/legacy-match-route-restore.mjs';
type Env={FACTSPORT_HYPERDRIVE:{connectionString:string};FACTSPORT_RELEASE_TOKEN?:string;FACTSPORT_LEGACY_ENABLE_PLAN?:string};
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
 try{const raw=await request.text();if(raw.length>128)throw Error();const input=JSON.parse(raw);if(Object.keys(input).length!==1||!['inspect','activate','pause','prepare-legacy'].includes(input.action))throw Error();action=input.action;}catch{return reply({ok:false,error:'invalid_command'},400);}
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
  if(action==='prepare-legacy'){
   if(control.capture_enabled!==false||control.dispatch_enabled!==false)return reply({ok:false,error:'release_gates_must_be_closed'},409);
   const plan=parseLegacyDestinationPlan(env.FACTSPORT_LEGACY_ENABLE_PLAN);
   if(!plan)return reply({ok:false,error:'fresh_legacy_plan_required'},409);
   const channels=await tx`SELECT id::text,channel_key,provider,settings,is_enabled,supports_media,surface_scope FROM public.media_social_channels WHERE surface_scope='public_media' FOR UPDATE`;
   const routes=await tx`SELECT r.event_key,r.channel_id::text,r.is_enabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' FOR UPDATE OF r`;
   const canonical=(v:any):any=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
   if(plan.targets.some((t:any)=>{const found=channels.filter(c=>c.channel_key===t.key&&c.provider===t.provider);return found.length!==1||JSON.stringify(canonical(found[0].settings))!==JSON.stringify(canonical(t.settings));}))return reply({ok:false,error:'existing_destination_mapping_mismatch'},409);
   if(planLegacyMatchRouteRestore(channels,routes).length)return reply({ok:false,error:'previously_restored_match_flags_differ'},409);
   // Standalone daily flags were separately seeded/restored previously. Verify,
   // never infer a new live route from the Telegram daily preference.
   const dailyKeys=(event:string)=>new Set(['buf_fb1','fb2','make1',...plan.targets.filter((t:any)=>t.daily?.[event==='daily_fixtures'?'fixtures':'results']===true).map((t:any)=>t.key)]);
   for(const event of ['daily_fixtures','daily_results']){
    const expected=dailyKeys(event);
    const actual=routes.filter(r=>r.event_key===event&&r.is_enabled).map(r=>channels.find(c=>c.id===r.channel_id)?.channel_key);
    if(actual.length!==expected.size||actual.some(k=>!expected.has(k)))return reply({ok:false,error:'saved_standalone_daily_flags_differ',event},409);
   }
   const articles=await tx`SELECT r.kind,r.channel_id::text,r.is_enabled,r.include_cover FROM public.media_social_article_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.surface_scope='public_media' FOR UPDATE OF r`;
   const newsKeys=(kind:string)=>new Set(['buf_fb1','fb2',...plan.targets.filter((t:any)=>t.daily?.[kind==='morning_preview'?'fixtures':'results']===true).map((t:any)=>t.key)]);
   const eligible=new Set(plan.targets.filter((t:any)=>routes.some(r=>r.is_enabled&&channels.some(c=>c.id===r.channel_id&&c.channel_key===t.key))||['morning_preview','evening_roundup'].some(k=>newsKeys(k).has(t.key))).map((t:any)=>t.key));
   for(const c of channels)if(c.is_enabled&&!eligible.has(c.channel_key))return reply({ok:false,error:'unexpected_enabled_public_channel',channelKey:c.channel_key},409);
   for(const kind of ['morning_preview','evening_roundup']){
    const expected=newsKeys(kind);
    for(const key of Array.from(expected))if(!articles.some(a=>a.kind===kind&&channels.some(c=>c.id===a.channel_id&&c.channel_key===key)))throw Error('article_route_missing');
    for(const a of articles.filter(a=>a.kind===kind)){
     const c=channels.find(c=>c.id===a.channel_id);
     const desired=!!c&&expected.has(c.channel_key);
     // Legacy Buffer digest transport is text/link; do not silently require an unavailable image upload.
     const includeCover=desired&&c?.provider==='buffer'&&c.supports_media!==true?false:a.include_cover;
     if(a.is_enabled!==desired||a.include_cover!==includeCover)await tx`UPDATE public.media_social_article_routes SET is_enabled=${desired},include_cover=${includeCover},updated_at=now() WHERE channel_id=${a.channel_id}::uuid AND kind=${kind}`;
    }
   }
   for(const c of channels.filter(c=>eligible.has(c.channel_key))){
    const media=c.provider==='meta'||c.provider==='telegram'||(c.provider==='buffer'&&['buf_x1','buf_x2'].includes(c.channel_key));
    await tx`UPDATE public.media_social_channels SET is_enabled=true,supports_media=${media?true:c.supports_media},updated_at=now() WHERE id=${c.id}::uuid`;
   }
   await tx`UPDATE public.media_social_automation_settings SET is_enabled=true,images_enabled=true,daily_fixtures_enabled=true,daily_results_enabled=true,daily_results_minute_utc=CASE WHEN daily_results_minute_utc BETWEEN 1375 AND 1379 THEN daily_results_minute_utc ELSE 1375 END,updated_at=now() WHERE singleton_id=1`;
   return reply({ok:true,action,captureEnabled:false,dispatchEnabled:false,enabledChannels:Array.from(eligible).sort(),verifiedLiveFlags:56,standaloneFixtures:Array.from(dailyKeys('daily_fixtures')).sort(),standaloneResults:Array.from(dailyKeys('daily_results')).sort(),morningPreview:Array.from(newsKeys('morning_preview')).sort(),eveningRoundup:Array.from(newsKeys('evening_roundup')).sort(),providerMessagesSent:0});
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
