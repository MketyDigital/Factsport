// Integration exercise exclusively for the disposable PostgreSQL CI service.
// No Cloudflare binding, external provider calls, credentials or network posts.
import assert from 'node:assert/strict';
import postgres from 'postgres';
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
  assert.deepEqual({...slotRoutes},{count:35,disabled:true});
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
  console.log('Disposable match capture, routing, claim, one-time handoff, synthetic receipt, delayed scorer and isolated operator view verified under actual SQL roles.');
}finally{
  await sql.end();
}
`;
  assert.deepEqual({...slots},{count:5,disabled:true});
  const [slotRoutes]=await sql`SELECT count(*)::int AS count,bool_and(NOT r.is_enabled) AS disabled FROM public.media_social_event_routes r JOIN public.media_social_channels c ON c.id=r.channel_id WHERE c.channel_key ~ '^tg_public_[1-5]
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
  console.log('Disposable match capture, routing, claim, one-time handoff, synthetic receipt, delayed scorer and isolated operator view verified under actual SQL roles.');
}finally{
  await sql.end();
}
`;
  assert.deepEqual({...slotRoutes},{count:35,disabled:true});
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
  console.log('Disposable match capture, routing, claim, one-time handoff, synthetic receipt, delayed scorer and isolated operator view verified under actual SQL roles.');
}finally{
  await sql.end();
}
