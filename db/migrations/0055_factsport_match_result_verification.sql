-- Durable cross-provider final-score disagreement receipts.
-- Staging only through the ordered factsport_v2 migration chain; no match rows are changed.
BEGIN;

CREATE TABLE IF NOT EXISTS public.match_result_verification_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'football-data'),
  reason text NOT NULL CHECK (reason IN (
    'final-score-disagreement', 'non-played-status', 'possible-score-regression'
  )),
  canonical_status text NOT NULL,
  canonical_home_score integer CHECK (canonical_home_score IS NULL OR canonical_home_score >= 0),
  canonical_away_score integer CHECK (canonical_away_score IS NULL OR canonical_away_score >= 0),
  provider_status text NOT NULL,
  provider_home_score integer CHECK (provider_home_score IS NULL OR provider_home_score >= 0),
  provider_away_score integer CHECK (provider_away_score IS NULL OR provider_away_score >= 0),
  resolution_status text NOT NULL DEFAULT 'open'
    CHECK (resolution_status IN ('open', 'accepted_provider', 'kept_canonical', 'dismissed')),
  observation_count integer NOT NULL DEFAULT 1 CHECK (observation_count > 0),
  first_observed_at timestamptz NOT NULL DEFAULT now(),
  last_observed_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution_note text,
  CONSTRAINT match_result_verification_score_pairs CHECK (
    (canonical_home_score IS NULL) = (canonical_away_score IS NULL)
    AND (provider_home_score IS NULL) = (provider_away_score IS NULL)
  ),
  CONSTRAINT match_result_verification_resolution CHECK (
    (resolution_status = 'open' AND resolved_at IS NULL)
    OR (resolution_status <> 'open' AND resolved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS match_result_verification_open_unique
  ON public.match_result_verification_cases (
    match_id, provider, reason, provider_home_score, provider_away_score
  ) WHERE resolution_status = 'open';
CREATE INDEX IF NOT EXISTS match_result_verification_review_idx
  ON public.match_result_verification_cases (last_observed_at DESC, match_id)
  WHERE resolution_status = 'open';

REVOKE ALL ON public.match_result_verification_cases
  FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer,
       factsport_v2_competition_writer, factsport_v2_social_dispatcher;
GRANT SELECT, INSERT, UPDATE ON public.match_result_verification_cases
  TO factsport_v2_espn_writer;
GRANT SELECT ON public.match_result_verification_cases
  TO factsport_v2_editorial_writer;

COMMIT;
