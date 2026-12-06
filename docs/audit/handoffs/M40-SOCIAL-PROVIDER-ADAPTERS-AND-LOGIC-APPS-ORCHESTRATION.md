# M40 — Social provider adapters and Logic Apps orchestration

Date: 2026-11-09 (implementation); operational status updated 2026-12-06
Branch: refactor/factsport-v2
Status: source implementation committed; all activation flags remain unset.

## Implemented

- Added POST /api/internal/social/deliver. It reloads the claimed post from PostgreSQL, verifies outbox/attempt/lease ownership and expiry, revalidates the public media projection, and takes a provider_started_at lock so only one provider request can start for a delivery attempt.
- Direct Meta adapter:
  - Uses a server-only Page access token in the Authorization header, never in a URL or client bundle.
  - Uses the configured Graph API version (default v26.0).
  - Supports text/link posts and one-image photo posts. The scheduling action rejects more than one image for Meta until multi-photo delivery has a separately tested adapter.
  - Normalizes provider post ID/URL and distinguishes rate-limit retry from server/network ambiguity.
- Direct Telegram adapter:
  - Uses the bot token only server-side.
  - Supports sendMessage, sendPhoto and sendMediaGroup for up to four images.
  - Supports up to five configured destinations; if a later destination fails after an earlier send succeeded, returns unknown_result to prevent duplicate replays.
  - Enforces Telegram text/caption length and 5 MB URL-based image limits before sending.
- Buffer and Make use a shared secure HTTPS Logic Apps/APIM adapter. The URL must have no query-string credentials; a bearer secret is sent in the Authorization header. The request includes channel routing metadata, post content, public media URLs and the stable idempotency key. The adapter must return a provider post ID.
- Added a disabled-by-default Azure Logic Apps recurrence workflow template. It runs sequentially and calls claim -> deliver -> result. HTTP inputs/outputs are marked secure. It is the single intended scheduler; no Cloudflare Cron duplicate was added.
- Added migration 0036 for the provider_started_at lock and column-scoped dispatcher UPDATE grant.
- Added migration 0037 to constrain social channel providers to meta, telegram, buffer and make.
- Provider readiness requires actual server-side credentials/adapter URL and a high-entropy bearer secret, not just an operator toggle. Media capability additionally requires provider-specific image E2E readiness.

## Operational status (2026-12-06)

- The guarded staging migration workflow succeeded on commit 839c37bc1f3549c428d673a57e31de89cac82bc0.
- It connected as mketydbadmin to the verified factsport_v2 database and confirmed a complete 55-migration ledger (versions 0–54). No migration was pending (appliedCount: 0); this means migrations 0036 and 0037 are already present in staging, correcting the earlier status below.
- The temporary migration Worker was deleted successfully after verification.
- The Media sports-sync staging Logic App handoff completed and its first run succeeded. The two staging Cloudflare schedules are retired; the Logic App is the scheduler owner.
- These checks do not verify social provider delivery, production cutover, or the live public site. No provider credentials/readiness flags were enabled and no public posts were made.

## Safety and failure semantics

- Provider calls are not retried automatically when the response is ambiguous. Network timeout, server error, partial Telegram delivery or missing provider post ID returns unknown_result; the receipt endpoint dead-letters it for manual reconciliation.
- Rate-limited responses return retryable_failure with bounded exponential backoff. Permanent provider validation/permission errors are dead-lettered.
- The provider_started_at field prevents a second call for the same attempt. A process crash after provider handoff results in lease expiry and unknown_result.
- Meta tokens and Telegram bot tokens are Cloudflare secrets. Buffer/Make credentials are held by the secured Logic Apps/APIM connection. Channel settings contain only Page IDs, profile IDs, chat IDs and Make route keys.
- No provider credentials are committed. No channel is enabled by source changes.

## Validation

- The claim/result core and source provenance/social channel admin passed earlier isolated verification on commit 0cff3c6b4e28a27f52a8ef98d5a3fdcd7d85c53c (run 42560209590); that run predates the provider delivery adapter and Logic Apps template.
- The migration ledger is now verified complete in staging, but this is not a provider E2E pass.
- The current migration workflow completed typecheck, verified the exact Azure PostgreSQL admin Hyperdrive identity/TLS, confirmed ledger checksums through migration version 54 and deleted its temporary worker.

## Remaining acceptance

1. Provision the dedicated social dispatcher database login and Hyperdrive; verify effective grants and RLS/role boundaries.
2. Configure secure Cloudflare secrets and provider readiness flags only in staging, after private test destinations are available.
3. Configure the Logic Apps/APIM Buffer/Make adapter using managed identity or an authenticated APIM boundary; do not use a signed query-string Logic Apps URL.
4. Run private test-destination E2E for Meta text/image, Telegram text/photo/media-group/multi-destination, Buffer and Make. Verify returned post IDs and provider links.
5. Exercise concurrent claims, duplicate deliver requests, duplicate callbacks, 429 backoff, 5xx/timeout unknown-result, partial Telegram send, stale media, expired leases and manual reconciliation.
6. Only after all checks, enable the Logic Apps workflow and individual channel/provider readiness flags.

## Safety

No production resources, secrets, DNS, database migrations, social accounts, public posts or live social Logic Apps workflows were changed by the status verification.

## Required secret/binding names (names only; values never belong in Git)

- Dispatcher: FACTSPORT_SOCIAL_DISPATCH_READY, FACTSPORT_SOCIAL_DISPATCH_TOKEN, FACTSPORT_SOCIAL_DISPATCHER_HYPERDRIVE.
- Meta: FACTSPORT_SOCIAL_PROVIDER_META_READY, FACTSPORT_META_PAGE_ACCESS_TOKEN, optional FACTSPORT_META_GRAPH_API_VERSION.
- Telegram: FACTSPORT_SOCIAL_PROVIDER_TELEGRAM_READY, FACTSPORT_TELEGRAM_BOT_TOKEN.
- Buffer/Make: FACTSPORT_SOCIAL_PROVIDER_BUFFER_READY / FACTSPORT_SOCIAL_PROVIDER_MAKE_READY, FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL (HTTPS, no query string), FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN.
- Image capability: FACTSPORT_SOCIAL_MEDIA_META_READY, FACTSPORT_SOCIAL_MEDIA_TELEGRAM_READY, FACTSPORT_SOCIAL_MEDIA_BUFFER_READY and FACTSPORT_SOCIAL_MEDIA_MAKE_READY. Set only after provider-specific image E2E.
