-- Track confirmed final-result provenance and stable Football-data observations.
-- Only score conflicts on ESPN-linked matches may be corrected by this writer.
BEGIN;

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS final_result_provider text,
  ADD COLUMN IF NOT EXISTS final_result_verified_at timestamptz;

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_final_result_provider_check,
  ADD CONSTRAINT matches_final_result_provider_check
    CHECK (final_result_provider IS NULL OR final_result_provider IN ('espn', 'football-data'));

CREATE TABLE IF NOT EXISTS public.football_data_final_result_candidates (
  match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  provider_status text NOT NULL CHECK (provider_status IN ('FINISHED', 'AWARDED')),
  home_score integer NOT NULL CHECK (home_score >= 0),
  away_score integer NOT NULL CHECK (away_score >= 0),
  observation_count integer NOT NULL DEFAULT 1 CHECK (observation_count > 0),
  first_observed_at timestamptz NOT NULL DEFAULT now(),
  last_observed_at timestamptz NOT NULL DEFAULT now(),
  provider_last_updated_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS football_data_final_candidates_age_idx
  ON public.football_data_final_result_candidates (last_observed_at DESC);

ALTER TABLE public.match_result_verification_cases
  ADD COLUMN IF NOT EXISTS enforced_home_score integer
    CHECK (enforced_home_score IS NULL OR enforced_home_score >= 0),
  ADD COLUMN IF NOT EXISTS enforced_away_score integer
    CHECK (enforced_away_score IS NULL OR enforced_away_score >= 0),
  ADD COLUMN IF NOT EXISTS enforced_at timestamptz;

REVOKE ALL ON public.football_data_final_result_candidates
  FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer,
       factsport_v2_competition_writer, factsport_v2_social_dispatcher,
       factsport_v2_editorial_writer;
GRANT SELECT, INSERT, UPDATE ON public.football_data_final_result_candidates
  TO factsport_v2_espn_writer;
GRANT UPDATE (final_result_provider, final_result_verified_at)
  ON public.matches TO factsport_v2_espn_writer;
GRANT SELECT (final_result_provider, final_result_verified_at)
  ON public.matches TO factsport_v2_reader, factsport_v2_editorial_writer;

COMMIT;
