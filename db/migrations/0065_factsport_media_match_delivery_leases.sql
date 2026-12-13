-- Separate match-event delivery lease and receipt boundary. Default disabled.
BEGIN;
ALTER TABLE public.media_social_capture_control
  ADD COLUMN IF NOT EXISTS dispatch_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.media_social_match_delivery_attempts
  ADD COLUMN IF NOT EXISTS provider_started_at timestamptz;
GRANT SELECT (singleton_id,capture_enabled,dispatch_enabled) ON public.media_social_capture_control
  TO factsport_v2_social_dispatcher;
GRANT SELECT (singleton_id,is_enabled,images_enabled) ON public.media_social_automation_settings
  TO factsport_v2_social_dispatcher;
GRANT SELECT (event_key,channel_id,is_enabled) ON public.media_social_event_routes
  TO factsport_v2_social_dispatcher;
GRANT UPDATE (outcome,provider_request_id,provider_post_id,provider_response,error_code,error_message,finished_at,provider_started_at)
  ON public.media_social_match_delivery_attempts TO factsport_v2_social_dispatcher;
CREATE INDEX IF NOT EXISTS media_social_match_deliveries_lease_idx
  ON public.media_social_match_deliveries(lease_expires_at) WHERE status='processing';
COMMIT;
