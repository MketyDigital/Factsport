-- Read-only editorial operator visibility. No credentials, settings, snapshots,
-- destination identifiers, raw provider payloads, or runtime write privileges.
BEGIN;
CREATE VIEW public.media_social_match_delivery_operator
WITH (security_barrier=true) AS
SELECT d.id AS delivery_id,e.match_id,e.event_type,e.detected_at,
  left(e.event_payload->'match'->>'home_team',120) AS home_team,
  left(e.event_payload->'match'->>'away_team',120) AS away_team,
  c.display_name,c.provider,d.status,d.attempts,d.available_at,d.updated_at,
  d.last_error_code, a.outcome AS latest_outcome,
  a.provider_started_at,a.finished_at,
  (d.provider_post_id IS NOT NULL OR a.provider_post_id IS NOT NULL) AS has_provider_receipt,
  CASE WHEN a.provider_response->>'destinationCount' ~ '^[0-5]$'
    THEN (a.provider_response->>'destinationCount')::integer END AS confirmed_destinations,
  CASE WHEN a.provider_response->>'expectedDestinationCount' ~ '^[0-5]$'
    THEN (a.provider_response->>'expectedDestinationCount')::integer END AS expected_destinations,
  (d.status='dead_letter' AND a.outcome='unknown_result') AS needs_reconciliation
FROM public.media_social_match_deliveries d
JOIN public.media_social_match_events e ON e.id=d.event_id
JOIN public.media_social_channels c ON c.id=d.channel_id
LEFT JOIN LATERAL (
 SELECT outcome,provider_started_at,finished_at,provider_post_id,provider_response
 FROM public.media_social_match_delivery_attempts
 WHERE delivery_id=d.id ORDER BY attempt_number DESC LIMIT 1
) a ON true;
REVOKE ALL ON public.media_social_match_delivery_operator
FROM PUBLIC,factsport_v2_reader,factsport_v2_schedule_writer,
 factsport_v2_espn_writer,factsport_v2_media_automation_writer,factsport_v2_social_dispatcher;
GRANT SELECT ON public.media_social_match_delivery_operator TO factsport_v2_editorial_writer;
COMMIT;
