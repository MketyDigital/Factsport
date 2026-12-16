const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const socialSql = read('db/migrations/0009_factsport_media_social_publishing.sql');
const grantsSql = read('db/migrations/0010_factsport_editorial_writer_grants.sql');
const revisionSql = read('db/migrations/0011_factsport_editorial_revision_workflow.sql');
const legacyMediaSql = read('db/migrations/0012_factsport_editorial_legacy_media_mapping.sql');
const teamMediaGrants = read('db/migrations/0013_factsport_editorial_team_media_grants.sql');
const revisionMediaSql = read('db/migrations/0014_factsport_revision_scoped_media.sql');
const socialAutomationSql = read('db/migrations/0015_factsport_social_event_automation.sql');
const socialOutboxSql = read('db/migrations/0016_factsport_media_social_event_outbox.sql');
const socialRoute = read('app/api/social/route.ts');
const archivedSocialRoute = read('docs/audit/legacy-source/api-social-route-v1.ts.txt');
const publicAdapter = read('lib/adapters/postgres-editorial.ts');
const newsListing = read('app/news/page.tsx');
const newsArticle = read('app/news/[slug]/page.tsx');
const actions = read('app/admin/news/actions.ts');
const socialActions = read('app/admin/social/actions.ts');
const page = read('lib/adapters/postgres-admin-workspace.ts');
const adapter = read('lib/adapters/postgres-client.ts');
const ui = read('app/admin/news/NewsroomClient.tsx');
const mediaUpload = read('app/api/admin/media/route.ts');
const imageInspection = read('lib/media/image-inspection.ts');
const mediaActions = read('app/admin/news/media-actions.ts');

test('social publishing is a separate durable Media workflow', () => {
  assert.match(socialSql, /CREATE TABLE IF NOT EXISTS public\.media_social_channels/i);
  assert.match(socialSql, /CREATE TABLE IF NOT EXISTS public\.media_social_publications/i);
  assert.match(socialSql, /CREATE TABLE IF NOT EXISTS public\.media_social_delivery_attempts/i);
  assert.match(socialSql, /CREATE TABLE IF NOT EXISTS public\.media_social_outbox/i);
  assert.match(socialSql, /idempotency_key text NOT NULL UNIQUE/i);
  assert.match(socialSql, /settings::text !~\* '"\(access_token\|refresh_token\|token\|secret\|password\|api_key\)"'/i);
  assert.match(socialSql, /lease_expires_at timestamptz/i);
  assert.match(socialSql, /UNIQUE \(publication_id, attempt_number\)/i);
  assert.match(socialSql, /REVOKE ALL ON public\.media_social_channels[\s\S]*factsport_v2_reader/i);
  assert.doesNotMatch(socialSql, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});

test('editorial writer privileges are isolated from public and sports runtimes', () => {
  assert.match(grantsSql, /factsport_v2_editorial_writer/i);
  assert.match(grantsSql, /GRANT SELECT, INSERT, UPDATE ON public\.editorial_articles/i);
  assert.match(grantsSql, /GRANT SELECT, INSERT, UPDATE ON public\.editorial_article_revisions/i);
  assert.match(grantsSql, /GRANT SELECT, INSERT, UPDATE ON public\.media_social_outbox/i);
  assert.match(grantsSql, /factsport_v2_reader, factsport_v2_schedule_writer, factsport_v2_espn_writer/i);
  assert.doesNotMatch(grantsSql, /GRANT .* ON public\.matches/i);
  assert.doesNotMatch(grantsSql, /GRANT .* ON public\.predictions/i);
  assert.doesNotMatch(grantsSql, /GRANT .*DELETE|GRANT .*TRUNCATE/i);
});

test('CMS write path uses a dedicated Hyperdrive binding and no Supabase fallback', () => {
  assert.match(adapter, /FACTSPORT_EDITORIAL_HYPERDRIVE/);
  assert.match(adapter, /There is deliberately no DATABASE_URL or Supabase service-role fallback/i);
  assert.ok(actions.includes('withFactsportEditorialPostgres'));
  assert.ok(page.includes('withFactsportEditorialPostgres'));
  assert.ok(!actions.includes('getSupabaseAdmin'));
  assert.ok(!page.includes('getSupabaseAdmin'));
});

test('editorial lifecycle requires review before publication and records revisions', () => {
  assert.ok(actions.includes("status='draft'"));
  assert.ok(actions.includes("status='in_review'"));
  assert.ok(actions.includes("status='published'"));
  assert.ok(actions.includes('editorial_article_revisions'));
  assert.ok(actions.includes('directHumanRelease'));
  assert.ok(actions.includes('humanReviewConfirmed'));
  assert.ok(actions.includes('workflow_status=\'approved\''));
  assert.ok(actions.includes('publishApprovedEditorial'));
  assert.ok(actions.includes('reviewed_by'));
  assert.ok(actions.includes('reviewed_at'));
  assert.ok(ui.includes('Save draft'));
  assert.ok(ui.includes('Submit for review'));
  assert.ok(ui.includes('Review & approve AI draft'));
  assert.ok(ui.includes('Review & approve legacy draft'));
  assert.ok(ui.includes('Publish article'));
});

test('CMS does not publish social content as articles or merge Prediction responsibilities', () => {
  assert.ok(ui.includes('Media content'));
  assert.ok(!actions.includes('prediction'));
  assert.ok(!actions.includes('settlement'));
  assert.ok(!actions.includes('winner'));
});


test('published article changes are versioned and reviewed without replacing live copy early', () => {
  assert.match(revisionSql, /workflow_status IN \('draft', 'in_review', 'approved', 'published', 'rejected', 'superseded'\)/i);
  assert.match(revisionSql, /submitted_by uuid REFERENCES public\.app_users/i);
  assert.match(revisionSql, /reviewed_by uuid REFERENCES public\.app_users/i);
  assert.match(actions, /Published content is immutable until its replacement revision is approved/i);
  assert.match(actions, /workflow_status='superseded'/i);
  assert.match(actions, /workflow_status='in_review'/i);
  assert.match(actions, /workflow_status='published'/i);
  assert.match(page, /FROM public\.editorial_article_revisions/i);
});


test('legacy match-story team names and logos map to rights-cleared V2 media assets', () => {
  assert.match(legacyMediaSql, /team_1_name text/i);
  assert.match(legacyMediaSql, /team_2_name text/i);
  assert.match(legacyMediaSql, /legacy_media_references jsonb/i);
  assert.match(legacyMediaSql, /CREATE TABLE IF NOT EXISTS public\.editorial_article_team_media/i);
  assert.match(legacyMediaSql, /team_side IN \('team_1', 'team_2'\)/i);
  assert.match(legacyMediaSql, /rights_reviewed_by IS NOT NULL/i);
  assert.match(teamMediaGrants, /factsport_v2_editorial_writer/i);
  assert.match(publicAdapter, /team_1_logo_key, team_2_logo_key/i);
  assert.match(newsListing, /row\.team_1_logo_key/);
  assert.match(newsArticle, /article\.team_1_logo_key/);
});


test('social scheduling is attributed and cancellation cannot race an active delivery', () => {
  assert.match(socialActions, /idempotency_key, created_by, updated_by/i);
  assert.match(socialActions, /media_social_outbox/i);
  assert.match(socialActions, /FOR UPDATE/i);
  assert.match(socialActions, /already being delivered or has completed/i);
  assert.match(socialActions, /authorizeMediaEditorialAction\('social'\)/);
  assert.match(socialActions, /authorization\.user\.domainUserId/);
});


test('editorial media uploads are private, validated, hashed and rights-reviewed before attachment', () => {
  assert.match(imageInspection, /MAX_EDITORIAL_IMAGE_BYTES = 8 \* 1024 \* 1024/i);
  assert.match(mediaUpload, /MAX_EDITORIAL_IMAGE_BYTES/);
  assert.match(imageInspection, /image\/jpeg[\s\S]*image\/png[\s\S]*image\/webp/i);
  assert.match(mediaUpload, /EDITORIAL_IMAGE_MIME_TYPES\.has\(file\.type\)/);
  assert.match(mediaUpload, /validImageSignature/i);
  assert.match(mediaUpload, /SHA-256/i);
  assert.match(mediaUpload, /factsportMediaBucket/);
  assert.match(mediaUpload, /rights_status, is_public, uploaded_by/i);
  assert.match(mediaUpload, /'pending', false/i);
  assert.match(mediaUpload, /isSameOriginRequest/);
  assert.match(mediaActions, /rights_reviewed_by/);
  assert.match(mediaActions, /rights_reviewed_at/);
  assert.match(mediaActions, /Hero and inline images require descriptive alt text/);
  assert.match(mediaActions, /workflow_status='draft'/);
  assert.match(mediaActions, /editorial_article_revision_media/);
  assert.doesNotMatch(mediaActions.slice(0, mediaActions.indexOf('export async function revokeMediaRights')), /is_public=false/);
  assert.match(actions, /editorial_article_revision_media/);
  assert.match(actions, /is_public=true/);
  assert.match(actions, /Hero and inline images require descriptive alt text before publication/);
  assert.match(actions, /team 1 logo requires the corresponding team name/);
  assert.match(revisionMediaSql, /CREATE TABLE IF NOT EXISTS public\.editorial_article_revision_media/i);
  assert.match(revisionMediaSql, /public_media_assets[\s\S]*EXISTS \([\s\S]*editorial_articles/i);
  assert.match(revisionMediaSql, /GRANT SELECT, INSERT, UPDATE ON public\.editorial_article_revision_media/i);
  assert.match(ui, /Approve rights & attach/);
});


test('legacy match-event social behaviour is preserved as V2 policy but cannot invoke legacy Supabase sender', () => {
  assert.match(socialAutomationSql, /fallback_first_match_when_no_vip_today boolean NOT NULL DEFAULT true/i);
  assert.match(socialAutomationSql, /images_enabled boolean NOT NULL DEFAULT false/i);
  assert.match(socialAutomationSql, /Premier League/);
  assert.match(socialAutomationSql, /Nigeria/);
  assert.match(socialAutomationSql, /'lineups'.*'buf_x1'.*true/s);
  assert.match(socialAutomationSql, /'goals'.*'fb1'.*true/s);
  assert.match(socialAutomationSql, /'fulltime'.*'make1'.*true/s);
  assert.match(socialAutomationSql, /INSERT INTO public\.media_social_channels[\s\S]*false\)/i);
  assert.match(socialAutomationSql, /REVOKE ALL ON public\.media_social_automation_settings/i);
  assert.match(socialRoute, /status: 410/);
  assert.match(socialRoute, /V2_SOCIAL_DISPATCHER_NOT_PROVISIONED/);
  assert.doesNotMatch(socialRoute, /createClient|SUPABASE_SERVICE_ROLE_KEY|BUFFER_ACCESS_TOKEN/);
  assert.match(archivedSocialRoute, /SAFETY_MAP/);
  assert.match(archivedSocialRoute, /normalizeLineupsEventConfig/);
  assert.match(archivedSocialRoute, /parseTemplate/);
  assert.match(archivedSocialRoute, /postToBufferWithRetry/);
  assert.match(archivedSocialRoute, /postToFbWithRetry/);
  assert.match(archivedSocialRoute, /postToMakeWithRetry/);
  assert.match(archivedSocialRoute, /telegram_bot_token/);
  assert.match(archivedSocialRoute, /TEMPORARY: images disabled for all outgoing posts/);
});


test('match-event fan-out has a durable Media outbox and a separate provider dispatcher identity', () => {
  assert.match(socialOutboxSql, /CREATE TABLE IF NOT EXISTS public\.media_social_match_events/i);
  assert.match(socialOutboxSql, /dedupe_key text NOT NULL UNIQUE/i);
  assert.match(socialOutboxSql, /UNIQUE \(match_id, event_key\)/i);
  assert.match(socialOutboxSql, /CREATE TABLE IF NOT EXISTS public\.media_social_match_deliveries/i);
  assert.match(socialOutboxSql, /UNIQUE \(event_id, channel_id\)/i);
  assert.match(socialOutboxSql, /lease_expires_at timestamptz/i);
  assert.match(socialOutboxSql, /CREATE TABLE IF NOT EXISTS public\.media_social_match_delivery_attempts/i);
  assert.match(socialOutboxSql, /factsport_v2_media_automation_writer/i);
  assert.match(socialOutboxSql, /factsport_v2_social_dispatcher/i);
  assert.match(socialOutboxSql, /GRANT SELECT ON public\.matches/i);
  assert.match(socialOutboxSql, /factsport_v2_editorial_writer/i);
  assert.doesNotMatch(socialOutboxSql, /GRANT .* ON public\.predictions/i);
  assert.doesNotMatch(socialOutboxSql, /GRANT .* ON public\.settlement/i);
});


test('public Media publisher attestations are enforced and legacy rows are reconciled before validation', () => {
  const enforcement = read('db/migrations/0026_factsport_public_media_attestation_enforcement.sql');
  assert.match(enforcement, /MEDIA_ATTESTATION_RECONCILIATION_REQUIRED/);
  assert.match(enforcement, /EDITORIAL_ATTESTATION_RECONCILIATION_REQUIRED/);
  assert.match(enforcement, /VALIDATE CONSTRAINT media_social_publications_public_delivery_requires_confirmation/);
  assert.match(enforcement, /editorial_revision_published_requires_public_media_attestation/);
  assert.match(enforcement, /VALIDATE CONSTRAINT editorial_revision_published_requires_public_media_attestation/);
  assert.doesNotMatch(enforcement, /UPDATE public\.media_social_publications|UPDATE public\.editorial_article_revisions/);
});


test('editorial asset previews require Media authorization and remain private and no-store', () => {
  const preview = read('app/api/admin/media/[id]/route.ts');
  const newsroom = read('app/admin/news/NewsroomClient.tsx');
  assert.match(preview, /authorizeMediaEditorialAction\('media'\)/);
  assert.match(preview, /FACTSPORT_EDITORIAL_HYPERDRIVE|withFactsportEditorialPostgres/);
  assert.match(preview, /factsportMediaBucket\(\)\.get/);
  assert.match(preview, /private, no-store/);
  assert.match(preview, /X-Content-Type-Options/);
  assert.match(preview, /PREVIEW_TYPES/);
  assert.match(newsroom, /\/api\/admin\/media\//);
  assert.doesNotMatch(preview, /public, max-age|public_media_assets/);
});


test('Media library is role-protected, paginated and exposes only private asset metadata', () => {
  const route = read('app/api/admin/media/route.ts');
  const page = read('app/admin/media/page.tsx');
  const client = read('app/admin/media/MediaLibraryClient.tsx');
  const layout = read('app/admin/layout.tsx');
  assert.match(route, /export async function GET/);
  assert.match(route, /authorizeMediaEditorialAction\('media'\)/);
  assert.match(route, /LIMIT \$\{limit \+ 1\} OFFSET \$\{offset\}/);
  assert.match(route, /Cache-Control': 'private, no-store/);
  assert.match(page, /authorizeMediaEditorialAction\('media'\)/);
  assert.match(client, /\/api\/admin\/media\?/);
  assert.match(client, /Load more assets/);
  assert.match(client, /Upload privately/);
  assert.match(client, /FormData/);
  assert.match(client, /It remains unavailable publicly until rights are reviewed/);
  assert.match(client, /rights_reference/);
  assert.match(layout, /href="\/admin\/media"/);
  assert.doesNotMatch(route, /public_media_assets|SUPABASE_SERVICE_ROLE_KEY/);
});


test('editorial composer preview reuses the exact sanitized public Markdown renderer', () => {
  const client = read('app/admin/news/NewsroomClient.tsx');
  const renderer = read('app/components/MarkdownRenderer.tsx');
  assert.match(client, /import MarkdownRenderer from '@\/app\/components\/MarkdownRenderer'/);
  assert.match(client, /Preview uses the same sanitized Markdown renderer/);
  assert.ok(client.includes('<MarkdownRenderer content={form.bodyMarkdown} disableExternalMedia />'));
  assert.match(client, /Not published/);
  assert.match(renderer, /rehypeSanitize/);
  assert.match(renderer, /rehypeSafeEmbeds/);
});


test('editorial composer can reuse only rights-approved, non-expired media assets', () => {
  const client = read('app/admin/news/NewsroomClient.tsx');
  const api = read('app/api/admin/media/route.ts');
  assert.match(client, /Reuse an existing approved asset/);
  assert.match(client, /rights_status\) &&/);
  assert.match(client, /owned', 'licensed', 'editorial_exception/);
  assert.match(client, /usage_expires_at/);
  assert.match(client, /setUploadedAsset\(\{ id: asset\.id/);
  assert.match(client, /reviewRightsAndAttachMedia/);
  assert.match(api, /authorizeMediaEditorialAction\('media'\)/);
});


test('reusing an approved asset in a new revision does not unpublish its existing public attachment', () => {
  const mediaActions = read('app/admin/news/media-actions.ts');
  assert.match(mediaActions, /INSERT INTO public\.editorial_article_revision_media/);
  assert.doesNotMatch(mediaActions.slice(0, mediaActions.indexOf('export async function revokeMediaRights')), /is_public=false/);
});


test('revision-scoped inline media is ordered, rights-filtered and projected only on published articles', () => {
  const migration = read('db/migrations/0027_factsport_revision_inline_media_gallery.sql');
  const mediaActions = read('app/admin/news/media-actions.ts');
  const publish = read('app/admin/news/actions.ts');
  const adapter = read('lib/adapters/postgres-editorial.ts');
  const article = read('app/news/[slug]/page.tsx');
  assert.match(migration, /placement IN \('hero', 'team_1', 'team_2', 'inline'\)/);
  assert.match(migration, /PRIMARY KEY \(revision_id, placement, position\)/);
  assert.match(migration, /public_editorial_article_inline_media/);
  assert.match(migration, /a\.status = 'published'/);
  assert.match(migration, /m\.rights_status IN \('owned', 'licensed', 'editorial_exception'\)/);
  assert.match(mediaActions, /ON CONFLICT \(revision_id, placement, position\)/);
  assert.match(publish, /attachment\.placement === 'inline'/);
  assert.match(publish, /placement='inline' AND position=/);
  assert.match(adapter, /public_editorial_article_inline_media/);
  assert.match(article, /article\.inline_media/);
  assert.match(article, /\/api\/media\//);
});

test('public article pages do not carry Prediction prize acquisition promotions', () => {
  const article = read('app/news/[slug]/page.tsx');
  assert.match(article, /Follow fixtures, live scores and match coverage/);
  assert.doesNotMatch(article, /Win Amazing Prizes|Start Predicting|Think You.*Know Football/);
});


test('editorial revision history is role-protected and restore creates a new draft without rewriting live publication', () => {
  const route = read('app/api/admin/news/[id]/revisions/route.ts');
  const actions = read('app/admin/news/actions.ts');
  const client = read('app/admin/news/NewsroomClient.tsx');
  assert.match(route, /authorizeMediaEditorialAction\('read'\)/);
  assert.match(route, /ORDER BY (?:r\.)?revision_number DESC/);
  assert.match(route, /LIMIT 50/);
  assert.match(route, /private, no-store/);
  assert.match(actions, /export async function restoreEditorialRevision/);
  assert.match(actions, /Restored from revision #/);
  assert.match(actions, /INSERT INTO public\.editorial_article_revision_media/);
  assert.match(actions, /workflow_status='draft'/);
  assert.match(actions, /if \(articles\[0\]\.status !== 'published'\)/);
  assert.match(client, /Revision history/);
  assert.match(client, /Restore as new draft/);
  assert.match(client, /live published article has not been changed/);
});


test('revision history compares metadata, media, videos and sources without activating paid private VOD', () => {
  const revisionRoute = read('app/api/admin/news/[id]/revisions/route.ts');
  const newsroomPage = read('lib/adapters/postgres-admin-workspace.ts');
  const videoPreview = read('app/admin/media/MediaVideoPreview.tsx');
  const previewRoute = read('app/api/admin/media/videos/[id]/preview/route.ts');
  assert.match(revisionRoute, /revision_media/);
  assert.match(revisionRoute, /revision_videos/);
  assert.match(revisionRoute, /revision_sources/);
  assert.match(revisionRoute, /editorial_article_sources/);
  assert.match(newsroomPage, /WHERE rm\.revision_id = COALESCE\(r\.id, published_revision\.id\)/);
  assert.match(ui, /Field-by-field changes/);
  assert.match(ui, /Image placements/);
  assert.match(ui, /Video clips/);
  assert.match(ui, /Source provenance/);
  // The owner prohibited paid Cloudflare Stream VOD in M53. Revision video
  // summaries remain visible, but do not reenable its old private player.
  assert.match(ui, /videoSummary\(selected\.revision_videos\)/);
  assert.doesNotMatch(ui, /<MediaVideoPreview/);
  assert.match(ui, /disableExternalMedia/);
  const markdownRenderer = read('app/components/MarkdownRenderer.tsx');
  assert.match(markdownRenderer, /disableExternalMedia = false/);
  assert.match(markdownRenderer, /External image omitted from private preview/);
  assert.match(markdownRenderer, /src\.startsWith\('\/'\)/);
  assert.match(markdownRenderer, /Third-party video embed is not loaded in the private editor preview/);
  assert.match(ui, /Desktop preview/);
  assert.match(ui, /Mobile preview/);
  assert.match(ui, /Search result preview/);
  assert.match(ui, /Social share preview/);
  assert.match(ui, /No ad or analytics scripts are loaded/);
  assert.match(videoPreview, /\/api\/admin\/media\/videos\//);
  assert.match(videoPreview, /iframeUrl/);
  assert.match(previewRoute, /authorizeMediaEditorialAction\('media'\)/);
  assert.match(previewRoute, /createFactsportStreamSignedToken/);
  assert.match(previewRoute, /private, no-store/);
});

test('optional VOD schema does not take the core newsroom or public article read path offline', () => {
  const revisionRoute = read('app/api/admin/news/[id]/revisions/route.ts');
  const publicEditorialAdapter = read('lib/adapters/postgres-editorial.ts');
  assert.match(page, /isFactsportMediaVideoSchemaReady\(\)/);
  assert.match(page, /revision_videos: \[\]/);
  assert.match(revisionRoute, /isFactsportMediaVideoSchemaReady\(\)/);
  assert.match(revisionRoute, /revision_videos: \[\]/);
  assert.match(publicEditorialAdapter, /isFactsportMediaVideoSchemaReady\(\)/);
  assert.match(publicEditorialAdapter, /: \[\]/);
  assert.doesNotMatch(page.slice(0, page.indexOf('if (!isFactsportMediaVideoSchemaReady')), /editorial_article_revision_videos|media_video_assets/);
});

test('draft saves carry forward the previous draft revision media attachments', () => {
  assert.match(actions, /let previousRevisionId: string \| null = null/);
  assert.match(actions, /workflow_status IN \('draft','in_review','approved'\)[\s\S]*ORDER BY revision_number DESC LIMIT 1 FOR UPDATE/);
  assert.match(actions, /INSERT INTO public\.editorial_article_revision_media[\s\S]*SELECT \$\{newRevision\[0\]\.id\}::uuid, placement, position, media_id, remove_media, now\(\)/);
  assert.match(actions, /WHERE revision_id=\$\{previousRevisionId\}::uuid/);
});

test('newsroom lists current revision media and allows audited removal from a draft', () => {
  const newsroomPage = read('lib/adapters/postgres-admin-workspace.ts');
  assert.match(newsroomPage, /COALESCE\(revision_media\.items, '\[\]'::jsonb\) AS revision_media/);
  assert.match(newsroomPage, /LEFT JOIN LATERAL \([\s\S]*editorial_article_revision_media/);
  assert.match(ui, /Attached to this draft revision/);
  assert.match(ui, /Remove from draft/);
  assert.match(ui, /removeRevisionMedia/);
  assert.match(mediaActions, /export async function removeRevisionMedia/);
  assert.match(mediaActions, /media_id, remove_media, updated_at/);
  assert.match(mediaActions, /media_detached/);
  assert.match(mediaActions, /remove_media=true/);
});


test('editorial uploads persist intrinsic dimensions and reject oversized image canvases', () => {
  assert.match(imageInspection, /function imageDimensions/);
  assert.match(mediaUpload, /imageDimensions\(file\.type, bytes\)/);
  assert.match(imageInspection, /getUint32\(16, false\)/);
  assert.match(imageInspection, /frameMarkers/);
  assert.match(imageInspection, /VP8X/);
  assert.match(imageInspection, /VP8L/);
  assert.match(imageInspection, /width > 16000 \|\| height > 16000/);
  assert.match(imageInspection, /width \* height > MAX_EDITORIAL_IMAGE_PIXELS/);
  assert.match(imageInspection, /MAX_EDITORIAL_IMAGE_PIXELS = 8_000_000/);
  assert.match(mediaUpload, /\$\{dimensions\.width\}, \$\{dimensions\.height\}/);
  assert.match(mediaUpload, /width, height, alt_text/);
});


test('editing a published article seeds its current hero, team logos and inline gallery into the new revision', () => {
  assert.match(actions, /else if \(currentStatus === 'published'\)/);
  assert.match(actions, /FROM public\.editorial_article_media[\s\S]*placement='hero'/);
  assert.match(actions, /placement='inline'/);
  assert.match(actions, /FROM public\.editorial_article_team_media/);
  assert.match(actions, /SELECT \$\{newRevision\[0\]\.id\}::uuid, team_side, 0, media_id, false, now\(\)/);
});


test('editorial upload rejects oversized request bodies before multipart parsing', () => {
  assert.match(mediaUpload, /content-length/);
  assert.match(mediaUpload, /MAX_EDITORIAL_IMAGE_BYTES \+ 64 \* 1024/);
  assert.match(mediaUpload, /status: 413/);
  assert.match(mediaUpload, /request\.formData\(\)/);
});


test('editorial draft preview includes the same NewsArtwork and sanitized Markdown components plus revision media', () => {
  assert.match(ui, /import NewsArtwork from '@\/app\/components\/NewsArtwork'/);
  assert.match(ui, /<NewsArtwork/);
  assert.match(ui, /previewHero/);
  assert.match(ui, /previewTeam1/);
  assert.match(ui, /previewTeam2/);
  assert.match(ui, /previewInline\.map/);
  assert.match(ui, /Private preview only/);
  assert.ok(ui.includes('<MarkdownRenderer content={form.bodyMarkdown} disableExternalMedia />'));
});


test('social publishing can attach only rights-cleared assets already exposed by the public Media view', () => {
  const socialAction = read('app/admin/social/actions.ts');
  const socialMediaRoute = read('app/api/admin/social/media/route.ts');
  const socialClient = read('app/admin/social/SocialClient.tsx');
  const socialPage = read('lib/adapters/postgres-admin-workspace.ts');
  assert.match(socialAction, /mediaAssetIds\?: string\[\]/);
  const capabilityMigration = read('db/migrations/0031_factsport_social_channel_media_capability.sql');
  assert.match(capabilityMigration, /supports_media boolean NOT NULL DEFAULT false/);
  assert.match(socialAction, /!channels\[0\]\.supports_media/);
  assert.match(socialClient, /selectedChannel\?\.supports_media/);
  assert.ok(socialAction.includes('EXISTS (') && socialAction.includes('public.editorial_article_media'));
  assert.match(socialAction, /rights_reviewed_by IS NOT NULL/);
  assert.match(socialAction, /usage_expires_at IS NULL OR m\.usage_expires_at > now\(\)/);
  assert.match(socialAction, /media_asset_ids/);
  assert.match(socialAction, /JSON\.stringify\(row\.media_asset_ids \|\| \[\]\)/);
  assert.match(socialMediaRoute, /authorizeMediaEditorialAction\('social'\)/);
  assert.ok(socialMediaRoute.includes('EXISTS (') && socialMediaRoute.includes('public.editorial_article_media'));
  assert.match(socialClient, /Attach public media \(up to four images\)/);
  assert.match(socialClient, /selectedMediaAssetIds\.length >= 4/);
  assert.match(socialPage, /p\.media_asset_ids/);
});


test('editorial source provenance is append-only in the CMS and public only with an approved article', () => {
  const sourceAction = read('app/admin/news/actions.ts');
  const newsroomPage = read('lib/adapters/postgres-admin-workspace.ts');
  const newsroomClient = read('app/admin/news/NewsroomClient.tsx');
  const sourceMigration = read('db/migrations/0033_factsport_public_editorial_sources.sql');
  const publicAdapter = read('lib/adapters/postgres-editorial.ts');
  const publicArticle = read('app/news/[slug]/page.tsx');
  assert.match(sourceAction, /export async function addEditorialSource/);
  assert.match(sourceAction, /INSERT INTO public\.editorial_article_sources/);
  assert.match(sourceAction, /source_added/);
  assert.match(sourceAction, /embedded credentials/);
  assert.match(newsroomPage, /public\.editorial_article_sources/);
  assert.match(newsroomClient, /Sources and editorial provenance/);
  assert.match(newsroomClient, /Add source reference/);
  assert.match(sourceMigration, /CREATE OR REPLACE VIEW public\.public_editorial_article_sources/);
  assert.match(sourceMigration, /a\.status='published'/);
  assert.match(sourceMigration, /a\.review_status='approved'/);
  assert.doesNotMatch(sourceMigration, /rights_reference/);
  assert.match(publicAdapter, /public\.public_editorial_article_sources/);
  assert.match(publicArticle, /Sources &amp; References/);
});


test('social channel administration is role-gated, secret-free and readiness-gated', () => {
  const socialAction = read('app/admin/social/actions.ts');
  const socialPage = read('lib/adapters/postgres-admin-workspace.ts');
  const socialClient = read('app/admin/social/SocialClient.tsx');
  const migration = read('db/migrations/0034_factsport_editorial_audit_and_social_channel_admin.sql');
  assert.match(socialAction, /authorizeMediaEditorialAction\('social_admin'\)/);
  assert.match(socialAction, /isFactsportSocialDispatchReady/);
  assert.match(socialAction, /isFactsportSocialProviderReady/);
  assert.match(socialAction, /isFactsportSocialMediaProviderReady/);
  assert.match(socialAction, /page_id/);
  assert.match(socialAction, /profile_id/);
  assert.match(socialAction, /telegramDestinationSettings/);
  assert.match(read('lib/media/telegram-destination-policy.mjs'), /chat_ids/);
  assert.match(socialAction, /route_key/);
  assert.match(socialAction, /never enter a page access token here/);
  assert.match(socialPage, /settings FROM public\.media_social_channels/);
  assert.match(socialClient, /Social channel connections/);
  assert.match(socialClient, /Access tokens, bot tokens and webhook URLs belong in secure/);
  assert.match(socialClient, /Save channel settings/);
  assert.match(migration, /media_detached/);
  assert.match(migration, /source_added/);
  assert.match(migration, /social_channel_configured/);
  assert.match(migration, /GRANT UPDATE \(is_enabled, supports_media, settings, updated_at\)/);
});


test('editorial source provenance follows immutable revision lifecycle and publishes only with the latest published revision', () => {
  const sourceAction = read('app/admin/news/actions.ts');
  const newsroomPage = read('lib/adapters/postgres-admin-workspace.ts');
  const sourceMigration = read('db/migrations/0035_factsport_revision_scoped_editorial_sources.sql');
  assert.match(sourceAction, /workflow_status='draft'[\s\S]*INSERT INTO public\.editorial_article_sources[\s\S]*revision_id/);
  assert.match(sourceAction, /WHERE revision_id=\$\{previousRevisionId\}::uuid/);
  assert.match(sourceAction, /WHERE revision_id=\([\s\S]*workflow_status='published'/);
  assert.match(sourceAction, /WHERE revision_id=\$\{revisionId\}::uuid/);
  assert.match(newsroomPage, /s\.revision_id=COALESCE\(r\.id, published_revision\.id\)/);
  assert.match(sourceMigration, /ADD COLUMN IF NOT EXISTS revision_id uuid/);
  assert.match(sourceMigration, /FOREIGN KEY \(article_id, revision_id\)/);
  assert.match(sourceMigration, /latest\.workflow_status='published'/);
  assert.match(sourceMigration, /latest\.revision_number DESC/);
  assert.match(sourceMigration, /Existing pending revisions inherit the article's previously published source list/);
  assert.match(sourceMigration, /workflow_status IN \('draft','in_review','approved','rejected'\)/);
});

 test('newsroom uses explicitly typed text arrays and JSON objects and preserves committed receipt',()=>{
  assert.match(actions,/ARRAY\(SELECT jsonb_array_elements_text/);
  assert.match(actions,/JSON\.stringify\(snapshot\)\}::text::jsonb/);
  assert.match(ui,/Canonical URL \(optional\)/);
  assert.match(ui,/Draft saved and reloaded from the database/);
  assert.match(ui,/factsport-newsroom-save-receipt/);
 });

 test('manual AI suggestion is grounded in its saved revision without invented external sources',()=>{
 assert.match(actions,/const sourceIds = \[source.revision_id, \.\.\.source.sources.map/);
 assert.doesNotMatch(actions,/Add at least one recorded source before requesting an AI suggestion/);
 assert.match(actions,/Do not invent citations or sources/);
 assert.match(ui,/Original Factsport reporting and match-statistics articles need no invented external source/);
 assert.match(actions,/assertExternalVideoSourceRights/);
 });


test('missing automated covers are recoverable without a new AI generation claim', () => {
  const generate = read('app/api/internal/editorial-ai/generate/route.ts');
  const store = read('lib/media/store-generated-cover.ts');
  const recovery = generate.slice(generate.indexOf('async function recoverGeneratedCover'), generate.indexOf('export async function POST'));
  assert.match(recovery, /g\.status='draft_created'/);
  assert.match(recovery, /a\.origin='automated' AND a\.status='draft'/);
  assert.match(recovery, /newer\.revision_number>r\.revision_number/);
  assert.match(recovery, /rm\.placement='hero' AND rm\.position=0/);
  assert.match(recovery, /LIMIT 1/);
  assert.ok(recovery.indexOf('if (dryRun) return') < recovery.indexOf('const cover = await createPrivateGeneratedCover'));
  assert.doesNotMatch(recovery, /createConfiguredAiProvider|generateDraft|UPDATE public\.media_ai_generation_runs/);
  assert.ok(generate.indexOf('if (input.coverRecovery !== undefined)') < generate.indexOf("diagnosticPhase = 'candidate_selection'"));
  assert.match(store, /input\.automatedRecovery/);
  assert.match(store, /revision\[0\]\?\.workflow_status!=='draft'/);
  assert.match(store, /if\(existing\.length\)return null/);
});

test('social cover requests cannot attach stale selections or bypass fresh confirmation', () => {
  const social = read('app/admin/social/SocialClient.tsx');
  assert.match(social, /const requestNumber=\+\+coverRequest\.current/);
  assert.match(social, /if\(requestNumber!==coverRequest\.current\)return/);
  assert.match(social, /cancelCoverSelection\(\); setChannelId/);
  assert.match(social, /cancelCoverSelection\(\); setArticleId/);
  assert.match(social, /cancelCoverSelection\(\);\s+setSelectedMediaAssetIds\(current/);
  assert.match(social, /if\(coverLoading\)return/);
  assert.match(social, /checked=\{publicContentConfirmed\} disabled=\{coverLoading\}/);
});
