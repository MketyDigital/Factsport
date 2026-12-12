-- Add only the missing canonical sports metadata permissions.
BEGIN;
GRANT UPDATE (lineups, referees, venue, season) ON public.matches TO factsport_v2_espn_writer;
DO $check$
BEGIN
  IF has_column_privilege('factsport_v2_espn_writer','public.matches','points_distributed','UPDATE')
    OR has_column_privilege('factsport_v2_espn_writer','public.matches','home_team','UPDATE')
    OR has_column_privilege('factsport_v2_espn_writer','public.matches','match_date','UPDATE') THEN
    RAISE EXCEPTION 'Unexpected ESPN writer privilege boundary';
  END IF;
END $check$;
COMMIT;
