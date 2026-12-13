-- Read-only legacy Supabase SQL Editor inventory. No secret values,
-- account identifiers, webhook URLs, message templates, or private chat IDs.
BEGIN TRANSACTION READ ONLY;
WITH source AS (
 SELECT social_config::jsonb AS cfg FROM public.site_settings WHERE id=1
), c AS (
 SELECT cfg,coalesce(cfg->'credentials','{}'::jsonb) AS creds FROM source
), channels AS (
 SELECT * FROM (VALUES
 ('buf_x1','buffer_x1_id','buffer_token'),
 ('buf_x2','buffer_x2_id','buffer_token'),
 ('buf_fb1','buffer_fb1_id','buffer_token'),
 ('buf_fb2','buffer_fb2_id','buffer_token'),
 ('fb1','fb1_id','fb1_token'),
 ('fb2','fb2_id','fb2_token'),
 ('make1','make_webhook_1','make_webhook_1'),
 ('make2','make_webhook_2','make_webhook_2')
 ) AS v(channel_key,account_key,credential_key)
), events AS (
 SELECT * FROM (VALUES ('goals'),('lineups'),('kickoff'),('fulltime'),
 ('halftime'),('var_overturn'),('penalty_awarded'),('daily_preview'),('daily_summary')) v(event_key)
)
SELECT jsonb_build_object(
 'sourceRows',(SELECT count(*) FROM source),
 'destinations',coalesce((SELECT jsonb_object_agg(channel_key,jsonb_build_object(
 'accountPresent',case when channel_key='buf_x1' then
 coalesce(nullif(btrim(creds->>'buffer_x1_id'),''),nullif(btrim(creds->>'buffer_x_id'),'')) is not null
 else nullif(btrim(creds->>account_key),'') is not null end,
 'credentialPresent',nullif(btrim(creds->>credential_key),'') is not null
 )) FROM c CROSS JOIN channels),'{}'::jsonb),
 'telegram',coalesce((SELECT jsonb_build_object(
 'credentialPresent',nullif(btrim(creds->>'telegram_bot_token'),'') is not null,
 'publicChannelCount',jsonb_array_length(case when jsonb_typeof(creds->'tg_general_channels')='array' then creds->'tg_general_channels' else '[]'::jsonb end),
 'previewPreferenceCount',(SELECT count(*) FROM jsonb_array_elements(case when jsonb_typeof(creds->'tg_general_channels')='array' then creds->'tg_general_channels' else '[]'::jsonb end) ch WHERE ch->'wants_preview' IS DISTINCT FROM 'false'::jsonb),
 'summaryPreferenceCount',(SELECT count(*) FROM jsonb_array_elements(case when jsonb_typeof(creds->'tg_general_channels')='array' then creds->'tg_general_channels' else '[]'::jsonb end) ch WHERE ch->'wants_summary' IS DISTINCT FROM 'false'::jsonb)
 ) FROM c),'{}'::jsonb),
 'savedPublicEventRoutes',coalesce((SELECT jsonb_object_agg(event_key,coalesce((SELECT jsonb_object_agg(k,v) FROM jsonb_each(case when jsonb_typeof(cfg->'events'->event_key)='object' then cfg->'events'->event_key else '{}'::jsonb end) AS e(k,v) WHERE k IN ('buf_x1','buf_x2','buf_fb1','buf_fb2','fb1','fb2','make1','make2','tg_general') AND jsonb_typeof(v)='boolean'),'{}'::jsonb)) FROM c CROSS JOIN events),'{}'::jsonb)
) AS legacy_social_inventory;
ROLLBACK;
