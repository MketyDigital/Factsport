-- Independent public Telegram destinations. Preserve the legacy group and
-- existing routes; all additional channels and event preferences default off.
BEGIN;
INSERT INTO public.media_social_channels
  (channel_key,display_name,provider,account_label,is_enabled,supports_media,surface_scope)
SELECT 'tg_public_'||n,'Telegram · public channel '||n,'telegram','Independent public Media destination',false,false,'public_media'
FROM generate_series(1,5) n
ON CONFLICT(channel_key) DO NOTHING;

INSERT INTO public.media_social_event_routes(event_key,channel_id,is_enabled)
SELECT e.event_key,c.id,false
FROM (VALUES ('goals'),('lineups'),('kickoff'),('fulltime'),('halftime'),('var_overturn'),('penalty_awarded')) e(event_key)
CROSS JOIN public.media_social_channels c
WHERE c.channel_key IN ('tg_public_1','tg_public_2','tg_public_3','tg_public_4','tg_public_5')
  AND c.provider='telegram'
ON CONFLICT(event_key,channel_id) DO NOTHING;
COMMIT;
