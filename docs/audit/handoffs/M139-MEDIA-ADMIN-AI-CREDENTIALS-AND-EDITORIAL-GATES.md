# M139 — Media AI credentials and editorial automation gates

Date: 2026-12-06  
Branch: `refactor/factsport-v2`  
Status: source implementation pushed and migration 0057 applied in staging; durable master secret, real provider credentials and automated AI job runner are not yet verified.

## User-approved configuration model

- A Factsport Media administrator enters either a Mkety Enterprise AI API credential or a Mkety Assist customer workspace `raw_model` credential in the protected Factsport admin UI.
- Provider API keys are encrypted with AES-256-GCM before PostgreSQL storage. Only the `media_admin` capability can read provider metadata or change the selected provider; the full key is never read back into the UI.
- No provider API key belongs in Worker bindings, GitHub secrets, or public configuration. A separate stable `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` must be stored as a Worker secret; it is the encryption key for admin-entered provider credentials, not an AI account key. It must be retained across deployments or saved ciphertext will no longer decrypt.
- Only one provider is selected at a time. No automatic provider/billing failover.
- Mkety Enterprise uses its nonstreaming `/api/v1/ai/chat/completions` API with stable idempotency and optional project scope. Assist uses the customer-scoped `/v1/chat/completions` raw-model mode with customer/key allowlists. Real account entitlement, host, model alias, credits and budget are not verified until a real scoped key is entered and an owner-approved staging request succeeds.

## Source implementation in this branch

- Added migration `0057_factsport_media_ai_credentials.sql` for encrypted credential metadata, active-provider uniqueness, least-privilege DB access and audit event names.
- Added `media_admin`-only `/admin/settings/ai` UI/actions, masked last-four display, no key readback, audit receipts, and encrypted key helpers.
- Added `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` validation to the manual staging app deployment path. The secret must be saved durably in GitHub Actions as a stable 32-byte canonical base64url value before a deployed admin can save provider credentials.
- Rebuilt the generated ordered migration chain to include migration 0057.
- Replaced the no-photo logo-only news fallback with an original CSS-based 2.5D editorial match illustration. A rights-cleared photo still takes priority. This is frontend fallback art, not a generated per-article image service.
- The current manual Newsroom suggestion remains a saved-draft editor assist. It does not save, approve, publish or claim that its output has been independently verified.

## Required gates before calling AI automation complete

1. Apply migration 0057 in staging and provision the durable encryption secret. Do not put a provider API key in the deployment workflow.
2. Have an authorized `media_admin` enter one least-privilege Enterprise or Assist key, then verify provider identity/model access, cost limits, idempotency behavior and sanitized errors using a non-public staging draft.
3. Build the scheduled Logic Apps-to-Factsport job path for sourced news drafts, previews, match analysis and results roundups. Input must come from canonical Factsport snapshots with stable source IDs and freshness boundaries; writes must be idempotent and unpublished.
4. Add deterministic claim-level validation against the supplied match/competition/source facts, plus stale, contradictory, incomplete and unsupported-claim rejection. A human editor must still check the draft; zero-error or fully human-authored language cannot be promised.
5. Persist the provider/model/job/source references and review-required status. Never auto-publish, auto-post socially, or fabricate quotes, match facts, results or imagery.
6. Generate original editorial visuals from approved templates or a rights-cleared image generation provider; keep team crests secondary and preserve per-article artwork review/rights metadata.

## Verification performed locally

- AES-GCM credential helper tests: 4/4 passed (round-trip/unique IV, tamper and wrong-key rejection, invalid key rejection, provider-origin allowlist).
- Media AI credential and policy checks: 7/7 passed.
- Full engine suite passed 369/369; TypeScript typecheck and `npm run build:vinext` both passed. The frontend build reported existing large-chunk and Vite import-optimization warnings.
- `git diff --check` passed.
- The pushed exact head `9fb6826e92f2148939fd7cef958a47d325623bb1` passed GitHub isolated verification, disposable PostgreSQL migration verification and native Vinext build. The guarded staging migration applied version 57 (`totalMigrations=58`, `appliedCount=1`) successfully.
- No live AI provider key, public publication, production cutover, or AI provider access test has been performed. The AI master secret is optional in the workflow but must be set durably before an admin can save a provider key.
