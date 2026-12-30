import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { isFactsportSocialMediaProviderReady, isFactsportSocialProviderReady, withFactsportSocialDispatcherPostgres, type FactsportSocialProvider } from '@/lib/adapters/postgres-client';
import { decodeDispatchMedia } from '@/lib/media/visual-artwork.mjs';
import { isSocialDispatcherRequestAuthorized,isSocialDispatcherProbeAuthorized } from '../_auth';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const BATCH_LIMIT = 10;
const LEASE_MINUTES = 5;
const MAX_ATTEMPTS = 6;

export async function POST(request: Request) {
  const releasePrepared=(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_RELEASE_PREPARED==='true';
  if(releasePrepared&&env.FACTSPORT_ENVIRONMENT!=='staging')return NextResponse.json({error:'Not found'},{status:404});
  const executeAuthorized=await isSocialDispatcherRequestAuthorized(request);
  const probeAuthorized=await isSocialDispatcherProbeAuthorized(request);
  const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
  if(!executeAuthorized&&!probeAuthorized)return reply({error:'Not found'},404);
  let command:unknown;
  try{
    const raw=await request.text();
    if(raw.length>1024)return reply({error:'Invalid request'},400);
    command=raw.trim()?JSON.parse(raw):{};
  }catch{return reply({error:'Invalid request'},400);}
  const keys=command&&typeof command==='object'&&!Array.isArray(command)?Object.keys(command):null;
  if(keys?.length===1&&keys[0]==='probe'&&(command as {probe?:unknown}).probe===true&&probeAuthorized){
    try{
      const [r]=await withFactsportSocialDispatcherPostgres(sql=>sql`SELECT current_database()='factsport_v2'
        AND current_user='factsport_v2_social_dispatcher_app'
        AND pg_has_role(current_user,'factsport_v2_social_dispatcher','USAGE') AS identity_ok,
        has_table_privilege(current_user,'public.media_social_outbox','SELECT') AND has_table_privilege(current_user,'public.media_social_outbox','UPDATE')
        AND has_table_privilege(current_user,'public.media_social_publications','SELECT')
        AND has_table_privilege(current_user,'public.media_social_delivery_attempts','INSERT')
        AND has_column_privilege(current_user,'public.media_social_delivery_attempts','provider_started_at','UPDATE')
        AND has_table_privilege(current_user,'public.public_social_media_assets','SELECT') AS grants_ok,
        (SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1) AS dispatch_enabled`);
      if(r?.identity_ok!==true||r.grants_ok!==true)throw Error('article_dispatch_identity_or_grants');
      return reply({status:'probe',identityOk:true,runtimeEnabled:(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_DISPATCH_READY==='true',canaryOnly:(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY==='true'||(releasePrepared&&r.dispatch_enabled!==true),releasePrepared});
    }catch{return reply({error:'Article dispatch probe not confirmed'},503);}
  }
  if(!executeAuthorized)return reply({error:'Not found'},404);
  // Aggregate-only receipts: exact command, existing dispatcher credential,
  // fixed public scope and a read-only transaction. Never claim, change
  // leases, expose post IDs/content or invoke a provider.
  if(keys?.length===1&&keys[0]==='receiptOnly'&&(command as {receiptOnly?:unknown}).receiptOnly===true){
    try{
      const rows=await withFactsportSocialDispatcherPostgres(sql=>sql.begin(async tx=>{
        await tx`SET TRANSACTION READ ONLY`;
        await tx`SET LOCAL statement_timeout='10s'`;
        const [identity]=await tx`SELECT current_database()='factsport_v2'
          AND current_user='factsport_v2_social_dispatcher_app'
          AND pg_has_role(current_user,'factsport_v2_social_dispatcher','USAGE')
          AND current_setting('transaction_read_only')='on' AS ok`;
        if(identity?.ok!==true)throw Error('article_receipt_identity');
        return tx`SELECT p.auto_article_kind AS kind,
          CASE WHEN c.channel_key ~ '^[a-zA-Z0-9_-]{1,64}$' THEN c.channel_key ELSE 'other' END AS channel_key,
          c.provider,p.status,o.status AS outbox_status,
          CASE WHEN p.last_error_code ~ '^[a-zA-Z0-9_.-]{1,100}$' THEN p.last_error_code ELSE NULL END AS publication_error,
          a.outcome AS attempt_outcome,
          CASE WHEN a.error_code ~ '^[a-zA-Z0-9_.-]{1,100}$' THEN a.error_code ELSE NULL END AS attempt_error,
          count(*)::int AS count,
          count(*) FILTER(WHERE p.provider_post_id IS NOT NULL)::int AS confirmed_provider_receipts,
          count(*) FILTER(WHERE a.provider_started_at IS NOT NULL)::int AS provider_handoffs,
          max(p.updated_at) AS last_updated
        FROM public.media_social_publications p
        JOIN public.media_social_channels c ON c.id=p.channel_id
        LEFT JOIN public.media_social_outbox o ON o.publication_id=p.id
        LEFT JOIN LATERAL (SELECT outcome,error_code,provider_started_at,provider_response
          FROM public.media_social_delivery_attempts WHERE publication_id=p.id ORDER BY attempt_number DESC LIMIT 1) a ON true
        WHERE p.auto_article_kind IN ('morning_preview','evening_roundup','news_article')
          AND p.article_id IS NOT NULL AND p.distribution_scope='public_media' AND c.surface_scope='public_media'
          AND p.updated_at>=now()-interval '14 days'
          AND COALESCE(a.provider_response->>'stagingCanary','false')<>'true'
        GROUP BY 1,2,3,4,5,6,7,8 ORDER BY max(p.updated_at) DESC LIMIT 101`;
      }));
      return reply({status:'receiptOnly',readOnly:true,identityOk:true,windowDays:14,truncated:rows.length>100,receipts:rows.slice(0,100)});
    }catch{return reply({error:'Article delivery receipts not confirmed'},503);}
  }
  const fixedCanary=(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY==='true';
  const canaryOnly=fixedCanary||releasePrepared&&keys?.[0]==='publicationId';
  if(canaryOnly&&env.FACTSPORT_ENVIRONMENT!=='staging')return reply({error:'Not found'},404);
  const selected=(command as {publicationId?:unknown})?.publicationId;
  const target=canaryOnly&&keys?.length===1&&keys[0]==='publicationId'&&typeof selected==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selected)?selected:null;
  if(canaryOnly&&!target)return reply({error:'Explicit staging canary publication required'},400);
  if(!keys||(!canaryOnly&&(keys.length>1||(keys.length===1&&(keys[0]!=='limit'||(command as {limit?:unknown}).limit!==1)))))return reply({error:'Invalid claim command'},400);
  // Standard claims a single job; a canary never drains the ordinary queue.
  const batchLimit=keys.length===1?1:BATCH_LIMIT;
  const workerId = crypto.randomUUID();
  const providerIds: FactsportSocialProvider[] = ['meta', 'telegram', 'buffer', 'make'];
  const readyProviders = providerIds.filter(isFactsportSocialProviderReady);
  const mediaReadyProviders = providerIds.filter(isFactsportSocialMediaProviderReady);
  const publicOrigin = new URL(request.url).origin;
  try {
    const result = await withFactsportSocialDispatcherPostgres(async sql => sql.begin(async tx => {
      if(releasePrepared){
        const [control]=await tx`SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1`;
        if(!control||(!target&&control.dispatch_enabled!==true)||(target&&control.dispatch_enabled!==false))return {workerId,claimed:0,jobs:[],releasePaused:true};
      }
      const expired = await tx`
        UPDATE public.media_social_outbox
        SET status='dead_letter', lease_owner=NULL, lease_expires_at=NULL,
            last_error_code='unknown_result', updated_at=now()
        WHERE status='processing' AND lease_expires_at < now()
          AND (${target}::uuid IS NULL OR publication_id=${target}::uuid)
        RETURNING publication_id, attempts
      `;
      for (const row of expired) {
        await tx`
          UPDATE public.media_social_publications
          SET status='failed', last_error_code='unknown_result',
              last_error_message='Dispatcher lease expired after provider handoff; reconcile before retrying.',
              locked_at=NULL, locked_by=NULL, updated_at=now()
          WHERE id=${row.publication_id}::uuid AND status='publishing'
        `;
        await tx`
          UPDATE public.media_social_delivery_attempts
          SET outcome='unknown_result', error_code='lease_expired',
              error_message='Provider result is unknown; automatic retry was suppressed.',
              finished_at=now()
          WHERE publication_id=${row.publication_id}::uuid
            AND attempt_number=${row.attempts} AND outcome='started'
        `;
      }

      const rejected = await tx`
        SELECT o.id AS outbox_id, p.id AS publication_id,
          CASE
            WHEN o.attempts >= ${MAX_ATTEMPTS} THEN 'max_attempts_reached'
            WHEN c.is_enabled=false THEN 'channel_disabled'
            WHEN c.surface_scope <> 'public_media' OR p.distribution_scope <> 'public_media' THEN 'invalid_distribution_scope'
            WHEN NOT ((p.public_content_confirmed_by IS NOT NULL AND p.public_content_confirmed_at IS NOT NULL) OR EXISTS (SELECT 1 FROM public.public_automatic_article_social_release ar WHERE ar.article_id=p.article_id AND ar.revision_id=p.article_revision_id AND ar.kind=p.auto_article_kind AND ar.policy=p.automatic_content_policy)) THEN 'missing_public_content_attestation'
            WHEN p.auto_article_kind IS NOT NULL AND p.scheduled_at < now()-interval '12 hours' THEN 'auto_article_expired'
            WHEN (p.auto_article_kind IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.public_social_article_route_enabled route WHERE route.kind=p.auto_article_kind AND route.channel_id=p.channel_id)) THEN 'auto_article_route_disabled'
            WHEN (p.article_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.public_social_article_release release
              WHERE release.article_id=p.article_id AND (p.article_revision_id IS NULL OR release.revision_id=p.article_revision_id)
            )) THEN 'article_release_no_longer_eligible'
            ELSE 'dispatch_not_eligible'
          END AS reason
        FROM public.media_social_outbox o
        JOIN public.media_social_publications p ON p.id=o.publication_id
        JOIN public.media_social_channels c ON c.id=p.channel_id
        WHERE o.status IN ('pending','retry')
          AND (${target}::uuid IS NULL OR (p.id=${target}::uuid AND (p.auto_article_kind IS NULL OR ${releasePrepared}::boolean) AND ((c.provider='meta' AND c.channel_key='fb1') OR (c.provider='telegram' AND c.channel_key IN ('tg_public_1','tg_public_2')))))
          AND o.available_at <= now()
          AND p.status IN ('scheduled','queued')
          AND p.scheduled_at <= now()
          AND (
            o.attempts >= ${MAX_ATTEMPTS}
            OR c.is_enabled=false
            OR c.surface_scope <> 'public_media'
            OR p.distribution_scope <> 'public_media'
            OR NOT ((p.public_content_confirmed_by IS NOT NULL AND p.public_content_confirmed_at IS NOT NULL) OR EXISTS (SELECT 1 FROM public.public_automatic_article_social_release ar WHERE ar.article_id=p.article_id AND ar.revision_id=p.article_revision_id AND ar.kind=p.auto_article_kind AND ar.policy=p.automatic_content_policy))
            OR (p.auto_article_kind IS NOT NULL AND p.scheduled_at < now()-interval '12 hours')
            OR (p.auto_article_kind IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.public_social_article_route_enabled route WHERE route.kind=p.auto_article_kind AND route.channel_id=p.channel_id))
            OR (p.article_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.public_social_article_release release
              WHERE release.article_id=p.article_id AND (p.article_revision_id IS NULL OR release.revision_id=p.article_revision_id)
            ))
          )
        ORDER BY o.available_at, o.created_at
        FOR UPDATE OF o, p SKIP LOCKED
        LIMIT 50
      `;
      for (const row of rejected) {
        await tx`
          UPDATE public.media_social_outbox
          SET status='dead_letter', lease_owner=NULL, lease_expires_at=NULL,
              last_error_code=${row.reason}, updated_at=now()
          WHERE id=${row.outbox_id}::uuid
        `;
        await tx`
          UPDATE public.media_social_publications
          SET status='failed', last_error_code=${row.reason},
              last_error_message='This scheduled post no longer meets the public Media dispatch requirements.',
              locked_at=NULL, locked_by=NULL, updated_at=now()
          WHERE id=${row.publication_id}::uuid
        `;
      }

      const jobs = await tx`
        WITH due AS (
          SELECT o.id AS outbox_id, p.id AS publication_id
          FROM public.media_social_outbox o
          JOIN public.media_social_publications p ON p.id=o.publication_id
          JOIN public.media_social_channels c ON c.id=p.channel_id
          WHERE o.status IN ('pending','retry')
            AND (${target}::uuid IS NULL OR (p.id=${target}::uuid AND (p.auto_article_kind IS NULL OR ${releasePrepared}::boolean) AND ((c.provider='meta' AND c.channel_key='fb1') OR (c.provider='telegram' AND c.channel_key IN ('tg_public_1','tg_public_2'))) AND o.attempts=0))
            AND o.available_at <= now()
            AND p.status IN ('scheduled','queued')
            AND p.scheduled_at <= now()
            AND c.is_enabled=true
            AND c.surface_scope='public_media'
            AND c.provider IN (SELECT jsonb_array_elements_text(${JSON.stringify(readyProviders)}::text::jsonb))
            AND (cardinality(p.media_asset_ids)=0 OR (c.supports_media=true AND c.provider IN (SELECT jsonb_array_elements_text(${JSON.stringify(mediaReadyProviders)}::text::jsonb))))
            AND p.distribution_scope='public_media'
            AND ((p.public_content_confirmed_by IS NOT NULL AND p.public_content_confirmed_at IS NOT NULL) OR EXISTS (SELECT 1 FROM public.public_automatic_article_social_release ar WHERE ar.article_id=p.article_id AND ar.revision_id=p.article_revision_id AND ar.kind=p.auto_article_kind AND ar.policy=p.automatic_content_policy))
            AND NOT (p.auto_article_kind IS NOT NULL AND p.scheduled_at < now()-interval '12 hours')
            AND NOT (p.auto_article_kind IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.public_social_article_route_enabled route WHERE route.kind=p.auto_article_kind AND route.channel_id=p.channel_id))
            AND NOT (p.article_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.public_social_article_release release
              WHERE release.article_id=p.article_id AND (p.article_revision_id IS NULL OR release.revision_id=p.article_revision_id)
            ))
            AND o.attempts < ${MAX_ATTEMPTS}
          ORDER BY o.available_at ASC, o.created_at ASC
          FOR UPDATE OF o, p SKIP LOCKED
          LIMIT ${batchLimit}
        ),
        claimed AS (
          UPDATE public.media_social_outbox o
          SET status='processing', attempts=o.attempts+1,
              lease_owner=${workerId}, lease_expires_at=now() + make_interval(mins => ${LEASE_MINUTES}),
              updated_at=now()
          FROM due
          WHERE o.id=due.outbox_id
          RETURNING o.id AS outbox_id, o.publication_id, o.attempts
        ),
        publishing AS (
          UPDATE public.media_social_publications p
          SET status='publishing', attempt_count=claimed.attempts,
              locked_at=now(), locked_by=${workerId}, updated_at=now()
          FROM claimed
          WHERE p.id=claimed.publication_id
          RETURNING p.id, p.channel_id, p.content_text, p.link_url,
                    p.media_asset_ids, p.scheduled_at, p.idempotency_key,
                    claimed.outbox_id, claimed.attempts
        )
        SELECT publishing.*,
          c.provider, c.channel_key, c.display_name, c.supports_media,
          CASE c.provider
            WHEN 'meta' THEN jsonb_build_object('pageId', c.settings->>'page_id')
            WHEN 'buffer' THEN jsonb_build_object('profileId', c.settings->>'profile_id')
            WHEN 'telegram' THEN jsonb_build_object('chatIds', c.settings->'chat_ids')
            WHEN 'make' THEN jsonb_build_object('routeKey', c.settings->>'route_key')
            ELSE '{}'::jsonb
          END AS provider_config,
          cardinality(publishing.media_asset_ids)::int AS expected_assets, media.items::text AS media_assets
        FROM publishing
        JOIN public.media_social_channels c ON c.id=publishing.channel_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', asset.id,
            'url', ${publicOrigin} || '/api/media/' || asset.object_key,
            'contentType', asset.content_type,
            'width', asset.width,
            'height', asset.height,
            'altText', asset.alt_text,
            'attribution', asset.attribution_text
          ) ORDER BY selected.ordinality), '[]'::jsonb) AS items
          FROM unnest(publishing.media_asset_ids) WITH ORDINALITY AS selected(id, ordinality)
          JOIN public.public_social_media_assets asset ON asset.id=selected.id
        ) media ON true
      `;

      const ready: any[] = [];
      for (const job of jobs) {
        const assets = decodeDispatchMedia(job.expected_assets,job.media_assets);
        if (!assets || (assets.length > 0 && !job.supports_media)) {
          await tx`
            INSERT INTO public.media_social_delivery_attempts
              (publication_id, attempt_number, outcome, error_code, error_message, finished_at)
            VALUES (
              ${job.id}::uuid, ${job.attempts}, 'permanent_failure',
              'media_not_public_or_channel_unsupported',
              'One or more attached images are no longer eligible for this public channel.',
              now()
            )
            ON CONFLICT (publication_id, attempt_number) DO UPDATE SET
              outcome='permanent_failure', error_code=EXCLUDED.error_code,
              error_message=EXCLUDED.error_message, finished_at=now()
          `;
          await tx`
            UPDATE public.media_social_outbox
            SET status='dead_letter', lease_owner=NULL, lease_expires_at=NULL,
                last_error_code='media_not_public_or_channel_unsupported', updated_at=now()
            WHERE id=${job.outbox_id}::uuid AND lease_owner=${workerId}
          `;
          await tx`
            UPDATE public.media_social_publications
            SET status='failed', last_error_code='media_not_public_or_channel_unsupported',
                last_error_message='One or more attached images are no longer eligible for this public channel.',
                locked_at=NULL, locked_by=NULL, updated_at=now()
            WHERE id=${job.id}::uuid AND locked_by=${workerId}
          `;
          continue;
        }
        await tx`
          INSERT INTO public.media_social_delivery_attempts
            (publication_id, attempt_number, outcome, provider_response)
          VALUES (${job.id}::uuid, ${job.attempts}, 'started', ${JSON.stringify(target?{stagingCanary:true}:{})}::text::jsonb)
          ON CONFLICT (publication_id, attempt_number) DO NOTHING
        `;
        ready.push({
          outboxId: job.outbox_id,
          publicationId: job.id,
          attemptNumber: job.attempts,
          workerId,
          idempotencyKey: job.idempotency_key,
          provider: job.provider,
          channelKey: job.channel_key,
          channelName: job.display_name,
          providerConfig: job.provider_config,
          contentText: job.content_text,
          linkUrl: job.link_url,
          scheduledAt: job.scheduled_at,
          media: assets,
        });
      }
      return { workerId, claimed: ready.length, jobs: ready };
    }));
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Social dispatcher claim failed', error);
    return NextResponse.json({ error: 'Social dispatch queue unavailable.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
