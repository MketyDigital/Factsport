-- Standalone factual social schedules and results, independent of AI articles.
-- Reuse the existing delivery ledger; no fabricated match FK, new queue or storage.
BEGIN;
ALTER TABLE public.media_social_automation_settings
 ADD COLUMN daily_fixtures_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN daily_results_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN daily_fixtures_minute_utc integer NOT NULL DEFAULT 420 CHECK (daily_fixtures_minute_utc BETWEEN 0 AND 1439),
 ADD COLUMN daily_results_minute_utc integer NOT NULL DEFAULT 15 CHECK (daily_results_minute_utc BETWEEN 0 AND 1439);

ALTER TABLE public.media_social_event_routes DROP CONSTRAINT media_social_event_routes_event_key_check;
ALTER TABLE public.media_social_event_routes ADD CONSTRAINT media_social_event_routes_event_key_check
 CHECK (event_key IN ('goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded','daily_fixtures','daily_results'));
ALTER TABLE public.media_social_event_templates DROP CONSTRAINT media_social_event_templates_event_key_check;
ALTER TABLE public.media_social_event_templates ADD CONSTRAINT media_social_event_templates_event_key_check
 CHECK (event_key IN ('goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded','daily_fixtures','daily_results'));
ALTER TABLE public.media_social_match_events ALTER COLUMN match_id DROP NOT NULL;
ALTER TABLE public.media_social_match_events DROP CONSTRAINT media_social_match_events_event_type_check;
ALTER TABLE public.media_social_match_events ADD CONSTRAINT media_social_match_events_event_type_check
 CHECK (event_type IN ('goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded','daily_fixtures','daily_results'));
ALTER TABLE public.media_social_match_events ADD CONSTRAINT media_social_match_events_scope_check
 CHECK ((event_type IN ('daily_fixtures','daily_results') AND match_id IS NULL AND match_version IS NULL
   AND event_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND dedupe_key=event_type||':'||event_key)
   OR (event_type NOT IN ('daily_fixtures','daily_results') AND match_id IS NOT NULL));
-- Explicit saved public defaults from legacy receipt 49094809647.
-- Telegram's mixed per-chat preferences cannot safely become a group post.
INSERT INTO public.media_social_event_routes(event_key,channel_id,is_enabled)
 SELECT e.event_key,c.id,c.channel_key IN ('buf_fb1','fb2','make1')
 FROM (VALUES ('daily_fixtures'),('daily_results')) e(event_key)
 CROSS JOIN public.media_social_channels c WHERE c.surface_scope='public_media'
 ON CONFLICT(event_key,channel_id) DO NOTHING;
GRANT SELECT (daily_fixtures_enabled,daily_results_enabled) ON public.media_social_automation_settings TO factsport_v2_social_dispatcher;
COMMIT;
