-- Keep ESPN/Football-data final-score disagreements open until a Media admin resolves them.
BEGIN;

ALTER TABLE public.match_result_verification_cases
  ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT;

REVOKE UPDATE ON public.match_result_verification_cases FROM factsport_v2_editorial_writer;
GRANT UPDATE (
  resolution_status, resolved_at, resolution_note, resolved_by,
  enforced_home_score, enforced_away_score, enforced_at
) ON public.match_result_verification_cases TO factsport_v2_editorial_writer;

GRANT SELECT ON public.football_data_final_result_candidates TO factsport_v2_editorial_writer;
GRANT SELECT (points_distributed) ON public.matches TO factsport_v2_editorial_writer;
GRANT UPDATE (
  home_score, away_score, final_result_provider, final_result_verified_at,
  source_updated_at, updated_at, version
) ON public.matches TO factsport_v2_editorial_writer;

COMMENT ON TABLE public.match_result_verification_cases IS
  'Private result disagreement queue. Football-data conflicts on ESPN-linked finals stay open until a Media admin accepts the provider result or keeps the canonical ESPN score.';

COMMIT;
