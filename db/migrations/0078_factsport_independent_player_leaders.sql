-- M431: players outside an independently ranked list have an unknown count.
BEGIN;
ALTER TABLE public.competition_player_stats
  ALTER COLUMN goals DROP NOT NULL,
  ALTER COLUMN goals DROP DEFAULT;
COMMIT;
