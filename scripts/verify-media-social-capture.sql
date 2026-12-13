-- Disposable PostgreSQL only. All fixtures and capture control changes roll back.
BEGIN;
DO $check$
BEGIN
  IF (SELECT capture_enabled FROM public.media_social_capture_control WHERE singleton_id=1)
    OR has_table_privilege('factsport_v2_espn_writer','public.media_social_match_transitions','INSERT')
    OR has_table_privilege('factsport_v2_social_dispatcher','public.media_social_match_transitions','SELECT')
    OR has_table_privilege('factsport_v2_media_automation_writer','public.media_social_capture_control','UPDATE')
    OR has_column_privilege('factsport_v2_media_automation_writer','public.media_social_match_transitions','new_snapshot','UPDATE')
    OR NOT has_column_privilege('factsport_v2_media_automation_writer','public.media_social_match_transitions','status','UPDATE')
    THEN RAISE EXCEPTION 'Capture privilege or default gate boundary failed';
  END IF;
END $check$;
INSERT INTO public.matches(id,league,home_team,away_team,match_date,status,home_score,away_score)
VALUES ('23100000-0000-4000-8000-000000000001','Premier League','Arsenal','Chelsea',now(),'LIVE',0,0);
UPDATE public.matches SET home_score=1 WHERE id='23100000-0000-4000-8000-000000000001';
DO $check$
BEGIN
  IF EXISTS(SELECT 1 FROM public.media_social_match_transitions WHERE match_id='23100000-0000-4000-8000-000000000001')
    THEN RAISE EXCEPTION 'Disabled capture wrote a transition';
  END IF;
END $check$;
UPDATE public.media_social_capture_control SET capture_enabled=true WHERE singleton_id=1;
-- Reproduce the existing staging bootstrap grants in this disposable transaction.
GRANT USAGE ON SCHEMA public TO factsport_v2_espn_writer;
GRANT SELECT ON public.matches TO factsport_v2_espn_writer;
GRANT UPDATE (home_score, version) ON public.matches TO factsport_v2_espn_writer;
SET ROLE factsport_v2_espn_writer;
UPDATE public.matches SET home_score=2,version=version+1 WHERE id='23100000-0000-4000-8000-000000000001';
UPDATE public.matches SET home_score=2 WHERE id='23100000-0000-4000-8000-000000000001';
RESET ROLE;
SAVEPOINT before_rollback;
UPDATE public.matches SET home_score=3 WHERE id='23100000-0000-4000-8000-000000000001';
ROLLBACK TO SAVEPOINT before_rollback;
SET ROLE factsport_v2_media_automation_writer;
DO $check$
BEGIN
  IF (SELECT count(*) FROM public.media_social_match_transitions WHERE match_id='23100000-0000-4000-8000-000000000001')<>1
    OR NOT EXISTS(SELECT 1 FROM public.media_social_match_transitions WHERE match_id='23100000-0000-4000-8000-000000000001'
      AND old_snapshot->>'home_score'='1' AND new_snapshot->>'home_score'='2'
      AND NOT(new_snapshot ? 'predictor') AND NOT(new_snapshot ? 'points_distributed'))
    THEN RAISE EXCEPTION 'Capture must preserve actual transition and rollback';
  END IF;
END $check$;
UPDATE public.media_social_match_transitions SET status='skipped',decision='ci_only',processed_at=now()
WHERE match_id='23100000-0000-4000-8000-000000000001';
RESET ROLE;
ROLLBACK;

-- M232: verify the independent dispatch gate and role boundaries without sending.
BEGIN;
DO $check$
BEGIN
  IF (SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1)
    OR has_column_privilege('factsport_v2_media_automation_writer','public.media_social_capture_control','dispatch_enabled','UPDATE')
    OR has_column_privilege('factsport_v2_social_dispatcher','public.media_social_capture_control','dispatch_enabled','UPDATE')
    OR NOT has_column_privilege('factsport_v2_social_dispatcher','public.media_social_capture_control','dispatch_enabled','SELECT')
    OR NOT has_column_privilege('factsport_v2_social_dispatcher','public.media_social_match_delivery_attempts','provider_started_at','UPDATE')
    OR has_column_privilege('factsport_v2_espn_writer','public.media_social_match_delivery_attempts','provider_started_at','UPDATE')
    OR has_column_privilege('factsport_v2_media_automation_writer','public.media_social_match_delivery_attempts','provider_started_at','UPDATE')
    THEN RAISE EXCEPTION 'Match social dispatch gate or role boundary failed';
  END IF;
END $check$;
SET ROLE factsport_v2_social_dispatcher;
SELECT c.capture_enabled,c.dispatch_enabled,s.is_enabled,s.images_enabled
FROM public.media_social_capture_control c
JOIN public.media_social_automation_settings s USING(singleton_id)
WHERE c.singleton_id=1;
SELECT event_key,channel_id,is_enabled FROM public.media_social_event_routes LIMIT 0;
SELECT provider_started_at FROM public.media_social_match_delivery_attempts LIMIT 0;
RESET ROLE;
ROLLBACK;
