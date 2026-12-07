-- Durable idempotency and review provenance for Logic Apps-triggered AI drafts.
-- This table records only private generation state; no workflow may auto-publish.
BEGIN;

CREATE TABLE IF NOT EXISTS public.media_ai_generation_runs (
  run_key text PRIMARY KEY CHECK (char_length(run_key) BETWEEN 20 AND 180),
  task text NOT NULL CHECK (task IN ('editorial-preview', 'match-analysis', 'results-roundup')),
  subject_key text NOT NULL CHECK (char_length(subject_key) BETWEEN 1 AND 120),
  source_fingerprint char(64) NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('generating', 'draft_created', 'needs_reconciliation', 'skipped')),
  source_snapshot jsonb NOT NULL CHECK (jsonb_typeof(source_snapshot) = 'object'),
  claim_source_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(claim_source_refs) = 'array'),
  provider_id text CHECK (provider_id IS NULL OR provider_id IN ('mkety-enterprise', 'mkety-assist')),
  model_ref text,
  article_id uuid REFERENCES public.editorial_articles(id) ON DELETE RESTRICT,
  revision_id uuid REFERENCES public.editorial_article_revisions(id) ON DELETE RESTRICT,
  content_sha256 char(64) CHECK (content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$'),
  error_code text CHECK (error_code IS NULL OR error_code ~ '^[a-zA-Z0-9_.-]{1,100}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT media_ai_generation_draft_link CHECK (
    (status <> 'draft_created') OR (article_id IS NOT NULL AND revision_id IS NOT NULL AND completed_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS media_ai_generation_subject_once_idx
  ON public.media_ai_generation_runs (task, subject_key);
CREATE INDEX IF NOT EXISTS media_ai_generation_recent_idx
  ON public.media_ai_generation_runs (created_at DESC, task, status);

COMMENT ON TABLE public.media_ai_generation_runs IS
  'Private Logic Apps AI generation ledger. Ambiguous provider outcomes are never retried blindly; drafts remain unpublished for human review.';

REVOKE ALL ON public.media_ai_generation_runs
  FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer,
       factsport_v2_espn_writer, factsport_v2_competition_writer,
       factsport_v2_social_dispatcher;
GRANT SELECT, INSERT, UPDATE ON public.media_ai_generation_runs
  TO factsport_v2_editorial_writer;

GRANT SELECT (
  id, api_id, espn_id, league, home_team, away_team, home_score, away_score,
  match_date, status, venue, stage, match_group, match_events, stats,
  source, source_updated_at, version, final_result_provider, final_result_verified_at
) ON public.matches TO factsport_v2_editorial_writer;

ALTER TABLE public.media_editorial_audit_events
  DROP CONSTRAINT IF EXISTS media_editorial_audit_events_action_check,
  ADD CONSTRAINT media_editorial_audit_events_action_check CHECK (action IN (
    'draft_saved', 'submitted_for_review', 'review_approved', 'review_rejected',
    'published', 'archived', 'media_uploaded', 'media_rights_reviewed',
    'media_detached', 'media_derivative_created', 'media_rights_revoked',
    'media_video_upload_started', 'media_video_uploaded', 'media_video_upload_failed',
    'media_video_rights_reviewed', 'media_video_rights_revoked',
    'media_video_attached', 'media_video_detached',
    'source_added', 'social_scheduled', 'social_cancelled',
    'social_channel_configured', 'social_delivery_reconciled_published',
    'social_delivery_requeued_after_no_post',
    'ai_provider_configured', 'ai_provider_disabled', 'ai_suggestion_generated', 'ai_draft_created',
    'membership_granted', 'membership_revoked'
  ));

COMMIT;
