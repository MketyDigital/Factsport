-- M433: never allow an automated refresh with a missing crest to erase a
-- previously accepted provider image on the same exact standings identity.
-- Does not add provider data, modify existing rows, or change writer grants.
BEGIN;

CREATE FUNCTION public.factsport_preserve_standings_crest()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.source IN ('football-data', 'espn')
     AND NEW.league_code IS NOT DISTINCT FROM OLD.league_code
     AND NEW.season IS NOT DISTINCT FROM OLD.season
     AND NEW.match_group IS NOT DISTINCT FROM OLD.match_group
     AND NEW.team_id IS NOT DISTINCT FROM OLD.team_id
     AND NEW.team_name IS NOT DISTINCT FROM OLD.team_name
     AND NULLIF(btrim(NEW.team_crest), '') IS NULL
     AND OLD.team_crest ~* '^https://(crests\.football-data\.org/[A-Za-z0-9_-]{1,70}\.(png|svg|jpg|jpeg|webp)|a\.espncdn\.com/i/teamlogos/(soccer|countries)/(500|500-dark|200|200-dark)/[A-Za-z0-9_-]{1,60}\.png)$'
  THEN
    NEW.team_crest := OLD.team_crest;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER factsport_preserve_standings_crest
BEFORE UPDATE ON public.competition_standings
FOR EACH ROW
EXECUTE FUNCTION public.factsport_preserve_standings_crest();

REVOKE ALL ON FUNCTION public.factsport_preserve_standings_crest() FROM PUBLIC;

COMMIT;
