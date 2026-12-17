import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import {
  isFactsportSocialMediaProviderReady,
  isFactsportSocialChannelReady,
  withFactsportSocialDispatcherPostgres,
  type FactsportSocialProvider,
} from '@/lib/adapters/postgres-client';
import { dispatchSocialProvider, providerError } from '@/lib/media/social-provider-delivery';
import { decodeDispatchMedia } from '@/lib/media/visual-artwork.mjs';
import { isSocialDispatcherRequestAuthorized } from '../_auth';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

type ClaimInput = { outboxId: string; publicationId: string; workerId: string; attemptNumber: number };
export async function POST(request: Request) {
  if (!(await isSocialDispatcherRequestAuthorized(request))) {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  let input: ClaimInput;
  try {
    const raw = await request.text();
    if (raw.length > 8_192) return NextResponse.json({ error: 'Delivery request too large.' }, { status: 413 });
    input = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid delivery request.' }, { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/i.test(input?.outboxId || '') ||
      !/^[0-9a-f-]{36}$/i.test(input?.publicationId || '') ||
      !/^[0-9a-f-]{36}$/i.test(input?.workerId || '') ||
      !Number.isInteger(input?.attemptNumber) || input.attemptNumber < 1) {
    return NextResponse.json({ error: 'Invalid delivery claim identity.' }, { status: 400 });
  }

  try {
    const job = await withFactsportSocialDispatcherPostgres(async sql => sql.begin(async tx => {
      const rows = await tx`
        SELECT o.id AS outbox_id, o.publication_id, o.status AS outbox_status,
               o.lease_owner, o.lease_expires_at, o.attempts,
               p.idempotency_key, p.content_text, p.link_url, p.media_asset_ids, p.auto_article_kind,
               c.provider, c.channel_key, c.settings, c.supports_media, c.is_enabled,
               c.surface_scope,p.distribution_scope,p.public_content_confirmed_by,p.public_content_confirmed_at,p.automatic_content_policy,(COALESCE(p.automatic_content_policy='factsport-daily-social-v1',false) AND EXISTS (SELECT 1 FROM public.public_automatic_daily_social_release ar WHERE ar.article_id=p.article_id AND ar.revision_id=p.article_revision_id AND ar.kind=p.auto_article_kind)) AS system_release_attested,p.status AS publication_status,
               attempt.id AS attempt_id, attempt.outcome, attempt.provider_started_at,
               attempt.provider_response->>'stagingCanary'='true' AS staging_canary,
               NOT (p.auto_article_kind IS NOT NULL AND p.scheduled_at < now()-interval '12 hours') AND NOT (p.article_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.public_social_article_release release
              WHERE release.article_id=p.article_id AND (p.article_revision_id IS NULL OR release.revision_id=p.article_revision_id)
            )) AND NOT (p.auto_article_kind IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.public_social_article_route_enabled route WHERE route.kind=p.auto_article_kind AND route.channel_id=p.channel_id)) AS article_release_eligible,
               cardinality(p.media_asset_ids)::int AS expected_assets, media.items::text AS media_assets
        FROM public.media_social_outbox o
        JOIN public.media_social_publications p ON p.id=o.publication_id
        JOIN public.media_social_channels c ON c.id=p.channel_id
        JOIN public.media_social_delivery_attempts attempt
          ON attempt.publication_id=p.id AND attempt.attempt_number=o.attempts
        LEFT JOIN LATERAL (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', asset.id, 'url', ${new URL(request.url).origin} || '/api/media/' || asset.object_key,
            'content_type', asset.content_type, 'byte_size', asset.byte_size,
            'width', asset.width, 'height', asset.height,
            'alt_text', asset.alt_text, 'attribution_text', asset.attribution_text
          ) ORDER BY selected.ordinality), '[]'::jsonb) AS items
          FROM unnest(p.media_asset_ids) WITH ORDINALITY AS selected(id, ordinality)
          JOIN public.public_social_media_assets asset ON asset.id=selected.id
        ) media ON true
        WHERE o.id=${input.outboxId}::uuid AND p.id=${input.publicationId}::uuid
        FOR UPDATE OF o, p, attempt
      `;
      const row = rows[0];
      if (!row || row.outbox_status !== 'processing' || row.lease_owner !== input.workerId ||
          Number(row.attempts) !== input.attemptNumber || row.outcome !== 'started' ||
          new Date(row.lease_expires_at).valueOf() <= Date.now()) {
        throw new Error('Dispatch claim is missing, expired or already consumed.');
      }
      if (row.provider_started_at) throw new Error('This delivery attempt has already started a provider request.');
      const releasePrepared=(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_RELEASE_PREPARED==='true';
      if(releasePrepared){
        const [control]=await tx`SELECT dispatch_enabled FROM public.media_social_capture_control WHERE singleton_id=1`;
        if(env.FACTSPORT_ENVIRONMENT!=='staging'||!control||(!row.staging_canary&&control.dispatch_enabled!==true)||(row.staging_canary&&control.dispatch_enabled!==false))throw Error('Release dispatch is paused.');
      }
      if (((env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY==='true'||row.staging_canary===true) &&
          (env.FACTSPORT_ENVIRONMENT!=='staging'||(!releasePrepared&&row.auto_article_kind!==null)||input.attemptNumber!==1||
           !((row.provider==='meta'&&row.channel_key==='fb1')||(row.provider==='telegram'&&['tg_public_1','tg_public_2'].includes(String(row.channel_key)))))) {
        throw new Error('Delivery is outside the staging canary scope.');
      }
      const decodedMedia=decodeDispatchMedia(row.expected_assets,row.media_assets);
      const media = decodedMedia||[];
      const mediaInvalid = !decodedMedia || (media.length>0 && !row.supports_media);
      const channelInvalid = row.article_release_eligible!==true || row.is_enabled!==true || row.surface_scope!=='public_media' || row.distribution_scope!=='public_media' || row.publication_status!=='publishing' || (!(row.public_content_confirmed_by && row.public_content_confirmed_at) && row.system_release_attested!==true);
      const supportedProvider = ['meta', 'telegram', 'buffer', 'make'].includes(String(row.provider));
      await tx`
        UPDATE public.media_social_delivery_attempts
        SET provider_started_at=now()
        WHERE id=${row.attempt_id}::uuid AND outcome='started' AND provider_started_at IS NULL
      `;
      return {
        outboxId: row.outbox_id, publicationId: row.publication_id,
        attemptNumber: row.attempts, idempotencyKey: row.idempotency_key,
        provider: row.provider as FactsportSocialProvider,
        channelKey: row.channel_key, settings: row.settings || {},
        contentText: row.content_text, linkUrl: row.link_url,
        media, mediaInvalid, supportedProvider, channelInvalid,
      };
    }));

    if (!job.supportedProvider) {
      return NextResponse.json(providerError('permanent_failure', 'social_provider_unsupported', 'This social provider is not supported by the V2 dispatcher.'), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (job.channelInvalid) return NextResponse.json(providerError('permanent_failure','channel_no_longer_eligible','Public channel or publication approval is no longer valid.'),{headers:{'Cache-Control':'no-store'}});
    if (job.mediaInvalid) {
      return NextResponse.json(providerError('permanent_failure', 'media_no_longer_public', 'One or more attached images are no longer eligible for public delivery.'), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (!isFactsportSocialChannelReady(job.provider,job.channelKey)) {
      return NextResponse.json(providerError('retryable_failure', 'provider_not_ready', 'Provider credentials or adapter readiness are not available.'), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (job.media.length && !isFactsportSocialMediaProviderReady(job.provider)) {
      return NextResponse.json(providerError('retryable_failure', 'provider_media_not_ready', 'Image delivery is not enabled for this provider yet.'), { headers: { 'Cache-Control': 'no-store' } });
    }

    const result = await dispatchSocialProvider(job);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Social provider delivery was not started or confirmed', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to start provider delivery.' }, {
      status: 409,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
