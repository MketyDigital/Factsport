# M139 — Media AI credentials and editorial automation gates

## Owner sequencing update — 2026-12-07

- Do not deploy or patch staging while the Media source scope remains open. The owner requires one consolidated staging verification after Media implementation is complete, followed by the coordinated cutover.
- The Football-data five-minute final-result check is now represented as an action in `infra/azure/logic-app-media-sports-sync-staging.json`. Each workflow run starts with ESPN live sync; on five-minute marks, Football-data final verification runs next after successful ESPN, then the slower schedule/competition refresh actions proceed. It uses the dedicated `FACTSPORT_ESPN_RESULT_SYNC_TOKEN`, with secure Logic Apps action I/O.
- Do not create a second scheduled Logic App for result verification. The canonical sports Logic App is the only scheduler definition; the final staging operation must deploy that full definition together with the completed Media source and then verify its action receipts.

## Current staging handoff — 2026-12-10
- The West US Flex poller package has since been deployed; function registration, authenticated deactivate, and Table Storage smoke are documented in M176 and the live-poller README. The latest protected app/browser staging run passed, but there was no current live fixture to exercise Azure room activation, ESPN ingest, failover or recovery.
- The app staging workflow defaults enable_azure_live_primary=false; do not treat successful app/browser staging as evidence that the Azure live-room primary passed runtime checks.
- The owner reports that the staging sports Logic App is running. Its latest action receipts have not been reviewed in this session; use the metadata-only receipt inspector to verify current run/action status, timing and provider codes without exposing secure inputs/outputs.
- See M177/M180 and docs/audit/handoffs/M175-LIVE-POLLER-STAGING-HANDOFF.md for current staging data findings and remaining release gates.
Status: encrypted admin credential settings and migration 0057 are in staging. This continuation adds the source-side Logic Apps AI draft runner, disabled-by-default staging workflow template, migration 0058 generation ledger and a manual staging deployment secret hook. The AI scheduler remains disabled; migration 0058, current-head deployment, durable encryption key and real provider access still require verification.

## 2026-12-08 consolidated staging retry

- The source-complete staging run `48029272323` reached the Worker deploy step but stopped before deploying because the saved `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` did not match the workflow's former canonical-base64url-only check. No staging Worker was deployed by that attempt.
- The staging workflow now passes the configured value through without an encoding requirement. Existing 32-byte base64url, base64, and hex values retain their original key bytes; other non-empty text is deterministically derived by the runtime. This setting is optional for deployment, but must be present and stable before an admin can save provider credentials.
- Retry the consolidated protected staging run on the next exact branch head. Provider API keys remain admin-entered and are not placed in GitHub Actions. Keep the configured master-key value unchanged across deployments so saved ciphertext remains decryptable.

## 2026-12-08 Worker deploy binding fix

- Staging run `48032353733` passed the regression, type, and native Worker build checks, then Cloudflare rejected the deploy because `FACTSPORT_LIVE_SYNC_TOKEN` is a required Worker secret binding and the workflow had not supplied it. The Worker was not deployed by that run.
- The staging workflow now creates and masks a separate random live-sync token for each staging deploy, adds it to the protected secrets file, and leaves `FACTSPORT_LIVE_AZURE_PRIMARY=false`. The ephemeral value is not stored in repository secrets or enabled for an Azure poller.
- Rerun the protected Media staging workflow on the updated branch head, then capture the browser and accessibility artifacts before owner review. No production domains or routes are changed by this workflow.

## 2026-12-08 staging browser audit findings

- Staging run `48033976576` deployed the Worker, passed the deny-by-default route check, captured all 40 viewport/page states, and passed the four match/team keyboard-navigation checks. The visual artifact bundle is `16155788489`.
- Axe reported one serious label/content-name mismatch on each tournament card (26 links per audit) at 320px and 1440px because a manually supplied `aria-label` omitted visible card content. The match centre also exposed a mismatch on the Goal Rush motion toggle in reduced-motion mode: its visible label was “Play” while its accessible name began “Resume”. No other axe violations were present in the audited routes.
- The tournament links now use their full visible content as the native link name, and the Goal Rush toggle's accessible name now includes its visible “Play”/“Pause” text. Regression coverage was added; the local suite passed 431/431 and TypeScript passed. Rerun the exact-head staging workflow and require a clean browser audit before owner acceptance.

## User-approved configuration model

- A Factsport Media administrator enters either a Mkety Enterprise AI API credential or a Mkety Assist customer workspace `raw_model` credential in the protected Factsport admin UI.
- Provider API keys are encrypted with AES-256-GCM before PostgreSQL storage. Only the `media_admin` capability can read provider metadata or change the selected provider; the full key is never read back into the UI.
- No provider API key belongs in Worker bindings, GitHub secrets, or public configuration. A separate stable `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` must be stored as a Worker secret; it is the encryption key for admin-entered provider credentials, not an AI account key. It must be retained across deployments or saved ciphertext will no longer decrypt.
- Only one provider is selected at a time. No automatic provider/billing failover.
- Mkety Enterprise uses its nonstreaming `/api/v1/ai/chat/completions` API with stable idempotency and optional project scope. Assist uses the customer-scoped `/v1/chat/completions` raw-model mode with customer/key allowlists. Real account entitlement, host, model alias, credits and budget are not verified until a real scoped key is entered and an owner-approved staging request succeeds.

## Source implementation in this branch

- Added migration `0057_factsport_media_ai_credentials.sql` for encrypted credential metadata, active-provider uniqueness, least-privilege DB access and audit event names.
- Added `media_admin`-only `/admin/settings/ai` UI/actions, masked last-four display, no key readback, audit receipts, and encrypted key helpers.
- The manual staging app deployment passes `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` as configured and no longer rejects it based on encoding. The runtime preserves established 32-byte encodings and derives key material from other non-empty text. Keep the configured value unchanged across deployments so saved ciphertext remains decryptable.
- Rebuilt the generated ordered migration chain to include migration 0057.
- Added migration `0058_factsport_media_ai_generation_runs.sql`: private idempotency/reconciliation ledger, narrow canonical match read grants and an audit event for AI-created drafts.
- Added a token-protected internal generation endpoint for fixture previews, recently verified final-match analysis and verified-results roundups. It selects canonical `matches` rows, checks freshness/verified final state, rechecks the same source fingerprint after generation and writes only `draft` + `pending` editorial records with revision-scoped sources. Daily generation limits and a lease prevent repeated provider spend; ambiguous results require operator reconciliation rather than blind retries.
- Added structured paragraph evidence validation: every paragraph cites exact canonical source fields and scalar values (including controlled nested stats and match-event fields); unknown IDs, paths, values, duplicate citations, missing evidence, and changed source fingerprints are rejected. This proves the cited data exists in the generation snapshot, but does **not** prove that natural-language wording logically follows from those values. Human verification remains mandatory, and drafts cannot be published by this job.
- Added a 30-minute Azure Logic App template with hidden HTTP inputs/outputs, no HTTP retries and `enabled=false` by default. It calls only the protected staging endpoint. The manual staging Worker deploy can inject a separate automation token from `FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN`; the provider credential remains admin-entered and encrypted in the database.
- Added `infra/azure/deploy-media-ai-staging-cloudshell.sh` for deploying that Logic App into `rg-factsport-v2-staging` in a disabled state. It prompts for the exact staging Worker origin and token without echoing the token, stores a temporary mode-600 ARM parameter file, and removes it on exit. `bash -n` and the helper contract test pass.
- The checked-in migration bundle contains 59 ordered migrations (0000–0058). Focused automation/validator tests pass 6/6, the full engine suite passes 375/375, TypeScript typecheck passes, `npm run build:vinext` passes, JSON parsing and `git diff --check` pass. Vinext reports existing lucide-react optimization and sourcemap warnings, plus a large client chunk.
- The first push's guarded staging migration halted before SQL apply because Wrangler 4.158.0 returned Cloudflare `10007` after uploading a newly named migration Worker. The migration workflow was updated to Wrangler 4.171.0, which includes Cloudflare's merged first-deploy fallback.
- Commit `eb0f366523a03bad00e434df5f69fa9fce87f637` passed isolated verification and the guarded staging migration. Run `47765000632` applied one migration to verified staging database `factsport_v2`: total migrations 59, last version 58. It deleted the temporary migration Worker. Migration 0058 is applied; the AI app endpoint and Logic App scheduler are not yet deployed/enabled.
- Replaced the no-photo logo-only news fallback with an original CSS-based 2.5D editorial match illustration. A rights-cleared photo still takes priority. This is frontend fallback art, not a generated per-article image service.
- The current manual Newsroom suggestion remains a saved-draft editor assist. It does not save, approve, publish or claim that its output has been independently verified.

## Required gates before calling AI automation complete

1. Apply migration 0057 in staging and provision the durable encryption secret. Do not put a provider API key in the deployment workflow.
2. Have an authorized `media_admin` enter one least-privilege Enterprise or Assist key, then verify provider identity/model access, cost limits, idempotency behavior and sanitized errors using a non-public staging draft.
3. Apply migration 0058 and deploy the current staging Worker with an independently generated 32+ character automation token; configure the same token as an Azure secure parameter. Keep the Logic App disabled until the protected dry-run, provider and DB preflight succeed.
4. Configure one provider in `/admin/settings/ai`, verify its account/model scope and cost/budget controls using a non-public staging request, then exercise dry-run and one real draft. Neither account entitlements nor model accuracy can be verified from repository code.
5. The source now checks paragraph evidence against exact canonical fields and values, in addition to source-fingerprint freshness. Logical entailment and editorial quality still require human review; validation cannot promise zero errors or fully human-authored language.
6. Verify ledger/audit receipts, admin review visibility, rejection behavior, safe manual reconciliation and absence from public read models. Never auto-publish, auto-post socially, or fabricate quotes, match facts, results or imagery.
7. Generate original editorial visuals from approved templates or a rights-cleared image generation provider; keep team crests secondary and preserve per-article artwork review/rights metadata.

## Verification performed locally

- AES-GCM credential helper tests: 4/4 passed (round-trip/unique IV, tamper and wrong-key rejection, invalid key rejection, provider-origin allowlist).
- Media AI credential and policy checks: 7/7 passed.
- Full engine suite passed 369/369; TypeScript typecheck and `npm run build:vinext` both passed. The frontend build reported existing large-chunk and Vite import-optimization warnings.
- `git diff --check` passed.
- The pushed exact head `9fb6826e92f2148939fd7cef958a47d325623bb1` passed GitHub isolated verification, disposable PostgreSQL migration verification and native Vinext build. The guarded staging migration applied version 57 (`totalMigrations=58`, `appliedCount=1`) successfully.
- The current continuation's source checks are complete as listed above; do not treat the draft automation as staging verified until migration 0058 and current-head protected staging complete.
- No live AI provider key, public publication, production cutover, or AI provider access test has been performed. The master key remains optional for deployment; if it is absent, admin key storage is unavailable. Any configured value must remain stable across deployments.

## 2026-12-08 result-review least-privilege and queue completion

- PostgreSQL requires `UPDATE` privilege to use `SELECT ... FOR SHARE`; the editorial role intentionally has read-only access to `football_data_final_result_candidates`. The result-review API now validates the stable candidate without that row lock and does not broaden the grant. Admins still need two matching observations separated by four minutes, and settled matches remain immutable.
- The open review queue now uses 100-row keyset pagination so older conflicts remain reachable, and its decision buttons have visible keyboard focus.
- Local verification passed: engine suite 433/433, TypeScript, and the native Vinext build. Exact-head isolated verification `48046037845` and native build `48046037806` passed on commit `740d6a3162dafd123e313085cc809ba7b5ee4db6`.
- Staging run `48042250027` succeeded on the previous source head `f5d5ee7`; it did not test migration 0060 because migration workflow run `48042073221` was skipped. Draft PR [#292](https://github.com/MketyDigital/Factsport/pull/292) now exposes the protected dispatch workflow and sets `cancel-in-progress: false`. It must be merged before the workflow can be manually dispatched on `refactor/factsport-v2`.
- The preflight found 354 matches across six competitions, 21 finished matches, and 217 overdue scheduled rows; all overdue rows were `source='football-data'` with no ESPN link. The master-key format restriction has since been removed: any configured non-empty text is accepted, while a missing value does not block deployment but leaves admin key storage unavailable.
