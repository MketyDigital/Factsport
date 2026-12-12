-- Schedule writer can fill the provider season without changing score or result ownership.
BEGIN;
GRANT UPDATE (season) ON public.matches TO factsport_v2_schedule_writer;
DO $check$
BEGIN
  IF has_column_privilege('factsport_v2_schedule_writer','public.matches','home_score','UPDATE')
    OR has_column_privilege('factsport_v2_schedule_writer','public.matches','away_score','UPDATE')
    OR has_column_privilege('factsport_v2_schedule_writer','public.matches','points_distributed','UPDATE') THEN
    RAISE EXCEPTION 'Unexpected schedule writer privilege boundary';
  END IF;
END $check$;
COMMIT;
