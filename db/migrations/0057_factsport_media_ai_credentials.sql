-- Admin-managed AI provider credentials are encrypted by the application
-- before reaching PostgreSQL. The credential itself is never stored in clear.
BEGIN;

CREATE TABLE IF NOT EXISTS public.media_ai_provider_credentials (
  provider_id text PRIMARY KEY
    CHECK (provider_id IN ('mkety-enterprise', 'mkety-assist')),
  api_base_url text NOT NULL
    CHECK (api_base_url ~ '^https://[^/]+/?$' AND char_length(api_base_url) <= 320),
  model_alias text NOT NULL
    CHECK (model_alias ~ '^[A-Za-z0-9._:/-]{1,120}$'),
  project_id text
    CHECK (project_id IS NULL OR (char_length(project_id) BETWEEN 1 AND 120 AND project_id !~ '[[:cntrl:]]')),
  api_key_ciphertext text NOT NULL CHECK (char_length(api_key_ciphertext) BETWEEN 32 AND 8192),
  api_key_iv text NOT NULL CHECK (api_key_iv ~ '^[A-Za-z0-9_-]{16}$'),
  key_version smallint NOT NULL DEFAULT 1 CHECK (key_version = 1),
  key_last4 char(4) NOT NULL CHECK (key_last4 ~ '^[ -~]{4}$'),
  is_active boolean NOT NULL DEFAULT false,
  configured_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS media_ai_one_active_provider_idx
  ON public.media_ai_provider_credentials (is_active) WHERE is_active = true;

COMMENT ON TABLE public.media_ai_provider_credentials IS
  'Server-only encrypted AI provider credentials. Ciphertext uses AES-256-GCM; plaintext is never returned by admin reads or public views.';

REVOKE ALL ON public.media_ai_provider_credentials
  FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer,
       factsport_v2_espn_writer, factsport_v2_competition_writer,
       factsport_v2_social_dispatcher;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_ai_provider_credentials
  TO factsport_v2_editorial_writer;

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
    'ai_provider_configured', 'ai_provider_disabled', 'ai_suggestion_generated',
    'membership_granted', 'membership_revoked'
  ));

COMMIT;
