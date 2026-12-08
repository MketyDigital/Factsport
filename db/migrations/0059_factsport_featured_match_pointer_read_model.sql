-- Include the explicitly selected Media match in the safe public homepage view.
-- Apply only after the full Media source review in the consolidated staging window.
BEGIN;

CREATE OR REPLACE VIEW public.public_featured_matches AS
SELECT
  m.id, m.league, m.home_team, m.away_team, m.home_score, m.away_score,
  m.match_date, m.status, m.home_logo, m.away_logo, m.venue, m.stage,
  m.match_group, m.espn_id, m.source, m.source_updated_at, m.version,
  m.is_featured, m.featured_rank, m.season,
  COALESCE(m.id = settings.featured_match_id, false) AS is_admin_featured
FROM public.matches AS m
LEFT JOIN public.homepage_settings AS settings ON settings.singleton = true
WHERE m.is_featured = true OR m.id = settings.featured_match_id;

REVOKE ALL ON public.public_featured_matches FROM PUBLIC;
GRANT SELECT ON public.public_featured_matches TO factsport_v2_reader;

COMMIT;
