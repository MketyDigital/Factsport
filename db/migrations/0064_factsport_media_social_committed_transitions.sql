-- Capture only canonical match changes, in their own committing transaction.
-- Capture is independently disabled by default; migration does not turn on posting.
BEGIN;

CREATE TABLE IF NOT EXISTS public.media_social_capture_control (
  singleton_id smallint PRIMARY KEY DEFAULT 1 CHECK (singleton_id=1),
  capture_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.media_social_capture_control(singleton_id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.media_social_match_transitions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id uuid NOT NULL,
  old_snapshot jsonb NOT NULL CHECK (jsonb_typeof(old_snapshot)='object'),
  new_snapshot jsonb NOT NULL CHECK (jsonb_typeof(new_snapshot)='object'),
  captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','queued','skipped','duplicate')),
  decision text,
  processed_at timestamptz,
  CHECK ((status='pending' AND processed_at IS NULL) OR (status<>'pending' AND processed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS media_social_match_transitions_pending_idx
  ON public.media_social_match_transitions(id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS media_social_match_transitions_match_pending_idx
  ON public.media_social_match_transitions(match_id,id) WHERE status='pending';

REVOKE ALL ON public.media_social_capture_control, public.media_social_match_transitions
  FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer, factsport_v2_espn_writer,
    factsport_v2_editorial_writer, factsport_v2_social_dispatcher, factsport_v2_media_automation_writer;
GRANT SELECT ON public.media_social_match_transitions, public.media_social_capture_control
  TO factsport_v2_media_automation_writer;
GRANT UPDATE (status,decision,processed_at) ON public.media_social_match_transitions
  TO factsport_v2_media_automation_writer;

CREATE OR REPLACE FUNCTION public.capture_media_social_match_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public
AS $capture$
DECLARE
  before_state jsonb;
  after_state jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.media_social_capture_control WHERE singleton_id=1 AND capture_enabled)
    THEN RETURN NEW;
  END IF;
  IF NEW.match_date < clock_timestamp()-interval '5 hours' OR NEW.match_date > clock_timestamp()+interval '4 hours'
    THEN RETURN NEW;
  END IF;
  IF ROW(OLD.status,OLD.home_score,OLD.away_score,OLD.match_events,OLD.lineups,OLD.final_result_provider,OLD.final_result_verified_at)
    IS NOT DISTINCT FROM ROW(NEW.status,NEW.home_score,NEW.away_score,NEW.match_events,NEW.lineups,NEW.final_result_provider,NEW.final_result_verified_at)
    THEN RETURN NEW;
  END IF;
  -- Explicit allowlist: no prediction, settlement, users, credentials, or private fields.
  before_state := jsonb_build_object(
    'id',OLD.id,'home_team',OLD.home_team,'away_team',OLD.away_team,'league',OLD.league,
    'status',OLD.status,'home_score',OLD.home_score,'away_score',OLD.away_score,'match_date',OLD.match_date,
    'match_events',OLD.match_events,'lineups',OLD.lineups,'stage',OLD.stage,'match_group',OLD.match_group,
    'version',OLD.version,'final_result_provider',OLD.final_result_provider,'final_result_verified_at',OLD.final_result_verified_at);
  after_state := jsonb_build_object(
    'id',NEW.id,'home_team',NEW.home_team,'away_team',NEW.away_team,'league',NEW.league,
    'status',NEW.status,'home_score',NEW.home_score,'away_score',NEW.away_score,'match_date',NEW.match_date,
    'match_events',NEW.match_events,'lineups',NEW.lineups,'stage',NEW.stage,'match_group',NEW.match_group,
    'version',NEW.version,'final_result_provider',NEW.final_result_provider,'final_result_verified_at',NEW.final_result_verified_at);
  INSERT INTO public.media_social_match_transitions(match_id,old_snapshot,new_snapshot)
    VALUES (NEW.id,before_state,after_state);
  RETURN NEW;
END $capture$;
REVOKE ALL ON FUNCTION public.capture_media_social_match_transition() FROM PUBLIC;
CREATE TRIGGER media_social_match_transition_capture
  AFTER UPDATE OF status,home_score,away_score,match_events,lineups,final_result_provider,final_result_verified_at
  ON public.matches FOR EACH ROW EXECUTE FUNCTION public.capture_media_social_match_transition();

COMMIT;
