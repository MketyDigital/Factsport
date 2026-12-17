// Integration exercise exclusively for the disposable PostgreSQL CI service.
// No Cloudflare binding, external provider calls, credentials or network posts.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {processNextDailySocial} from '../lib/media/process-daily-social.mjs';
import {processNextMatchSocialTransition} from '../lib/media/process-match-social-transition.mjs';
import {claimNextMatchDelivery,startMatchDelivery,recordMatchDeliveryResult} from '../lib/media/match-social-dispatch.mjs';

const connection=new URL(process.env.DATABASE_URL||'');
if(process.env.FACTSPORT_DISPOSABLE_SOCIAL_TEST!=='1'||!['localhost','127.0.0.1'].includes(connection.hostname)||connection.pathname!=='/factsport_v2'||connection.username!=='postgres')throw Error('disposable_test_only');
const sql=postgres(connection.href,{max:1,prepare:false,fetch_types:false});
const id='23300000-0000-4000-8000-000000000001';
const workerId='23300000-0000-4000-8000-000000000002';
try{
  const [identity]=await sql`SELECT current_database() AS database,current_user AS role`;
  assert.equal(identity.database,'factsport_v2');
  assert.equal(identity.role,'postgres');
  const [slots]=await sql`SELECT count(*)::int AS count,bool_and(NOT is_enabled AND NOT supports_media AND surface_scope='public_media') AS disabled FROM public.media_social_channels WHERE channel_key IN ('tg_public_1','tg_public_2','tg_public_3','tg_public_4','tg_public_5')`;
  assert.deepEqual({...slots},{count:5,disabled:true});
  const [slotRoutes]=await sql`SELECT count(*)::int AS count,bool_and(NOT r.is_enabled) AS disabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.channel_key IN ('tg_public_1','tg_public_2','tg_public_3','tg_public_4','tg_public_5')`;
  assert.deepEqual({...slotRoutes},{count:45,disabled:true});
  const [auditConstraint]=await sql`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.media_editorial_audit_events'::regclass AND conname='media_editorial_audit_events_action_check'`;
  assert.match(auditConstraint.definition,/social_channel_configured/);

  await sql`INSERT INTO public.matches(id,league,home_team,away_team,match_date,status,home_score,away_score)
    VALUES(${id}::uuid,'Premier League','Arsenal','Chelsea',now()-interval '12 minutes','LIVE',0,0)`;
  await sql`UPDATE public.media_social_capture_control SET capture_enabled=true,dispatch_enabled=true WHERE singleton_id=1`;
  await sql`UPDATE public.media_social_automation_settings SET is_enabled=true,images_enabled=false WHERE singleton_id=1`;
  await sql`UPDATE public.media_social_channels SET is_enabled=true WHERE channel_key='fb1'`;
  await sql`UPDATE public.media_social_event_routes SET is_enabled=true WHERE event_key='goals' AND channel_id=(SELECT id FROM public.media_social_channels WHERE channel_key='fb1')`;
  await sql`UPDATE public.matches SET home_score=1,version=version+1,match_events='[{"id":"ci-goal","type":"goal","player":"CI Player","time":"12","team":"home"}]'::jsonb WHERE id=${id}::uuid`;
  await sql`CREATE ROLE factsport_v2_media_automation_writer_app NOLOGIN INHERIT`;
  await sql`GRANT factsport_v2_media_automation_writer TO factsport_v2_media_automation_writer_app`;
  await sql`SET ROLE factsport_v2_media_automation_writer_app`;
  const planned=await processNextMatchSocialTransition(sql);
  assert.equal(planned.status,'queued');
  assert.equal(planned.deliveries,1);
  assert.equal((await processNextMatchSocialTransition(sql)).status,'empty');
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  const claimed=await claimNextMatchDelivery(sql,{workerId,readyProviders:['meta']});
  assert.equal(claimed.status,'claimed');
  assert.equal(claimed.job.eventType,'goals');
  assert.match(claimed.job.contentText,/Arsenal 1 – 0 Chelsea/);
  assert.equal((await claimNextMatchDelivery(sql,{workerId,readyProviders:['meta']})).status,'empty');
  assert.equal(await startMatchDelivery(sql,claimed.job),true);
  await assert.rejects(()=>startMatchDelivery(sql,claimed.job),/already_started/);
  // Synthetic provider receipt: no actual send.
  assert.deepEqual(await recordMatchDeliveryResult(sql,claimed.job,{outcome:'succeeded',providerPostId:'disposable-ci-receipt'}),{status:'completed',outcome:'succeeded'});
  const [receipt]=await sql`SELECT d.status,e.status AS event_status,a.outcome,a.provider_post_id
    FROM public.media_social_match_deliveries d JOIN public.media_social_match_events e ON e.id=d.event_id
    JOIN public.media_social_match_delivery_attempts a ON a.delivery_id=d.id WHERE d.id=${claimed.job.deliveryId}::uuid`;
  assert.deepEqual({...receipt},{status:'completed',event_status:'completed',outcome:'succeeded',provider_post_id:'disposable-ci-receipt'});
  await sql`RESET ROLE`;
  // The editorial view exposes only bounded diagnostics, not raw receipts.
  await sql`SET ROLE factsport_v2_editorial_writer`;
  const [view]=await sql`SELECT * FROM public.media_social_match_delivery_operator WHERE delivery_id=${claimed.job.deliveryId}::uuid`;
  assert.equal(view.status,'completed');
  assert.equal(view.has_provider_receipt,true);
  assert.equal(view.needs_reconciliation,false);
  for(const field of ['settings','content_snapshot','event_payload','provider_post_id','provider_response'])assert.ok(!Object.hasOwn(view,field));
  await assert.rejects(()=>sql`SELECT provider_response FROM public.media_social_match_delivery_attempts LIMIT 1`,/permission denied/);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_reader`;
  await assert.rejects(()=>sql`SELECT * FROM public.media_social_match_delivery_operator LIMIT 1`,/permission denied/);
  await sql`RESET ROLE`;
  // A score arrives first. Delayed committed commentary enriches the
  // original transition, never a new goal announcement or provider send.
  await sql`UPDATE public.matches SET home_score=2,version=version+1 WHERE id=${id}::uuid`;
  await sql`SET ROLE factsport_v2_media_automation_writer_app`;
  assert.deepEqual(await processNextMatchSocialTransition(sql),{status:'empty',decision:'awaiting_goal_commentary',deliveries:0});
  await sql`RESET ROLE`;
  await sql`UPDATE public.matches SET version=version+1,match_events=match_events||'[{"id":"ci-goal-2","type":"goal","player":"Late CI Player","time":"13","team":"home"}]'::jsonb WHERE id=${id}::uuid`;
  await sql`SET ROLE factsport_v2_media_automation_writer_app`;
  const clock=Date.now()+76_000;
  const late=await processNextMatchSocialTransition(sql,{nowMs:clock});
  assert.equal(late.status,'queued');
  assert.equal(late.deliveries,1);
  assert.equal((await processNextMatchSocialTransition(sql,{nowMs:clock})).status,'skipped');
  assert.equal((await processNextMatchSocialTransition(sql,{nowMs:clock})).status,'empty');
  await sql`RESET ROLE`;
  const goals=await sql`SELECT event_payload->'details'->>'scorer' AS scorer FROM public.media_social_match_events WHERE match_id=${id}::uuid AND event_type='goals'`;
  assert.equal(goals.length,2);
  assert.ok(goals.some(g=>g.scorer.includes('Late CI Player')));

  // Standalone factual posts share the durable ledger without inventing a
  // match foreign key or invoking any AI provider.
  const [dailyDefaults]=await sql`SELECT daily_fixtures_enabled,daily_results_enabled,daily_fixtures_minute_utc,daily_results_minute_utc FROM public.media_social_automation_settings WHERE singleton_id=1`;
  assert.deepEqual({...dailyDefaults},{daily_fixtures_enabled:false,daily_results_enabled:false,daily_fixtures_minute_utc:420,daily_results_minute_utc:15});
  const [dailyRoutes]=await sql`SELECT count(*)::int AS count FROM public.media_social_event_routes WHERE event_key IN ('daily_fixtures','daily_results')`;
  assert.equal(dailyRoutes.count,28);
  await sql`UPDATE public.media_social_match_deliveries SET status='cancelled' WHERE status IN ('pending','retry')`;
  const dailyClock=Date.now();
  const utc=new Date(dailyClock);
  const day=utc.toISOString().slice(0,10);
  const minute=utc.getUTCHours()*60+utc.getUTCMinutes();
  const fixtureId='25400000-0000-4000-8000-000000000001';
  await sql`INSERT INTO public.matches(id,league,home_team,away_team,match_date,status) VALUES(${fixtureId}::uuid,'Premier League','Daily Home','Daily Away',${day+'T12:00:00Z'}::timestamptz,'SCHEDULED')`;
  await sql`UPDATE public.media_social_automation_settings SET daily_fixtures_enabled=true,daily_fixtures_minute_utc=${minute} WHERE singleton_id=1`;
  await sql`UPDATE public.media_social_event_routes SET is_enabled=true WHERE event_key='daily_fixtures' AND channel_id=(SELECT id FROM public.media_social_channels WHERE channel_key='fb1')`;
  await sql`SET ROLE factsport_v2_media_automation_writer_app`;
  assert.deepEqual(await processNextDailySocial(sql,{nowMs:dailyClock}),{status:'queued',deliveries:1});
  assert.equal((await processNextDailySocial(sql,{nowMs:dailyClock})).status,'empty');
  await sql`RESET ROLE`;
  const [dailyEvent]=await sql`SELECT match_id,event_key,event_type FROM public.media_social_match_events WHERE dedupe_key=${'daily_fixtures:'+day}`;
  assert.deepEqual({...dailyEvent},{match_id:null,event_key:day,event_type:'daily_fixtures'});
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  const dailyClaim=await claimNextMatchDelivery(sql,{workerId,readyProviders:['meta']});
  assert.equal(dailyClaim.status,'claimed');assert.equal(dailyClaim.job.eventType,'daily_fixtures');
  assert.match(dailyClaim.job.contentText,/Daily Home vs Daily Away/);
  await sql`RESET ROLE`;
  await sql`UPDATE public.media_social_automation_settings SET daily_fixtures_enabled=false WHERE singleton_id=1`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.equal(await startMatchDelivery(sql,dailyClaim.job),false);
  await sql`RESET ROLE`;
  await sql`UPDATE public.media_social_automation_settings SET daily_fixtures_enabled=true WHERE singleton_id=1`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.equal(await startMatchDelivery(sql,dailyClaim.job),true);
  assert.deepEqual(await recordMatchDeliveryResult(sql,dailyClaim.job,{outcome:'succeeded',providerPostId:'disposable-daily-receipt'}),{status:'completed',outcome:'succeeded'});
  await sql`RESET ROLE`;
  // The article dispatcher sees only the latest publicly attested release.
  const actor='25900000-0000-4000-8000-000000000001';
  const article='25900000-0000-4000-8000-000000000002';
  const revision='25900000-0000-4000-8000-000000000003';
  const nextRevision='25900000-0000-4000-8000-000000000004';
  await sql`INSERT INTO public.app_users(id) VALUES(${actor}::uuid)`;
  await sql`INSERT INTO public.editorial_articles(id,slug,title,origin,status,review_status,reviewed_by,reviewed_at,published_at) VALUES(${article}::uuid,'disposable-social-release','Disposable article release','automated','published','approved',${actor}::uuid,now(),now())`;
  await sql`INSERT INTO public.editorial_article_revisions(id,article_id,revision_number,snapshot,workflow_status,submitted_by,submitted_at,reviewed_by,reviewed_at,published_at,public_media_policy_confirmed_by,public_media_policy_confirmed_at,public_media_policy_version) VALUES(${revision}::uuid,${article}::uuid,1,'{}'::jsonb,'published',${actor}::uuid,now(),${actor}::uuid,now(),now(),${actor}::uuid,now(),'disposable-test')`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  const eligible=async()=>Array.from(await sql`SELECT revision_id::text FROM public.public_social_article_release WHERE article_id=${article}::uuid`,row=>({...row}));
  assert.deepEqual(await eligible(),[{revision_id:revision}]);
  await assert.rejects(()=>sql`SELECT * FROM public.editorial_article_revisions LIMIT 1`,/permission denied/);
  await sql`RESET ROLE`;
  await sql`INSERT INTO public.editorial_article_revisions(id,article_id,revision_number,snapshot,workflow_status) VALUES(${nextRevision}::uuid,${article}::uuid,2,'{}'::jsonb,'draft')`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.deepEqual(await eligible(),[{revision_id:revision}]);
  await sql`RESET ROLE`;
  // Existing database constraint independently refuses unattested publication.
  await assert.rejects(()=>sql`UPDATE public.editorial_article_revisions SET workflow_status='published',submitted_by=${actor}::uuid,submitted_at=now(),reviewed_by=${actor}::uuid,reviewed_at=now(),published_at=now() WHERE id=${nextRevision}::uuid`,/editorial_revision_published_requires_public_media_attestation/);
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.deepEqual(await eligible(),[{revision_id:revision}]);
  await sql`RESET ROLE`;
  await sql`UPDATE public.editorial_article_revisions SET workflow_status='published',submitted_by=${actor}::uuid,submitted_at=now(),reviewed_by=${actor}::uuid,reviewed_at=now(),published_at=now(),public_media_policy_confirmed_by=${actor}::uuid,public_media_policy_confirmed_at=now(),public_media_policy_version='disposable-test' WHERE id=${nextRevision}::uuid`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.deepEqual(await eligible(),[{revision_id:nextRevision}]);
  await sql`RESET ROLE`;
  await sql`UPDATE public.editorial_articles SET status='archived' WHERE id=${article}::uuid`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.deepEqual(await eligible(),[]);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_reader`;
  await assert.rejects(()=>sql`SELECT * FROM public.public_social_article_release LIMIT 1`,/permission denied/);
  await sql`RESET ROLE`;
  // Daily article routes are independent, default-off and visible to the
  // dispatcher only through the enabled-route projection.
  const [articleRouteDefaults]=await sql`SELECT count(*)::int AS count,count(*) FILTER(WHERE is_enabled)::int AS enabled_count,count(*) FILTER(WHERE include_cover)::int AS cover_count FROM public.media_social_article_routes`;
  assert.equal(articleRouteDefaults.count,22);
  assert.equal(articleRouteDefaults.enabled_count,0);
  assert.equal(articleRouteDefaults.cover_count,22);
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.equal((await sql`SELECT * FROM public.public_social_article_route_enabled`).length,0);
  await assert.rejects(()=>sql`SELECT * FROM public.media_social_article_routes`,/permission denied/);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_editorial_writer`;
  const [configuredRoute]=await sql`UPDATE public.media_social_article_routes SET is_enabled=true WHERE kind='morning_preview' AND channel_id=(SELECT id FROM public.media_social_channels WHERE channel_key='fb1') RETURNING channel_id::text`;
  assert.ok(configuredRoute?.channel_id);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.deepEqual(Array.from(await sql`SELECT kind,channel_id::text FROM public.public_social_article_route_enabled ORDER BY kind`,row=>({...row})),[{kind:'morning_preview',channel_id:configuredRoute.channel_id},{kind:'news_article',channel_id:configuredRoute.channel_id}]);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_editorial_writer`;
  await sql`UPDATE public.media_social_article_routes SET is_enabled=false WHERE kind='morning_preview' AND channel_id=${configuredRoute.channel_id}::uuid`;
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_social_dispatcher`;
  assert.equal((await sql`SELECT * FROM public.public_social_article_route_enabled`).length,0);
  await sql`RESET ROLE`;
  await sql`SET ROLE factsport_v2_reader`;
  await assert.rejects(()=>sql`SELECT * FROM public.public_social_article_route_enabled`,/permission denied/);
  await sql`RESET ROLE`;
  console.log('Disposable live and daily delivery and exact article release boundary verified under actual SQL roles.');

}finally{
  await sql.end();
}
