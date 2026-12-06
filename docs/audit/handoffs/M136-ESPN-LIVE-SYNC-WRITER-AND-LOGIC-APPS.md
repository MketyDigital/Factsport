# M136 — ESPN live-sync writer and Logic Apps staging orchestration

Date: 2026-12-04  
Branch: `refactor/factsport-v2`  
Status: staging sports-sync Logic App is enabled after the owner-approved handoff; both staging Cloudflare scheduler triggers are retired and API-verified empty. Staging match, competition, provider preview, app-build, route-security and browser-audit checks pass. Production cutover remains open.

## Implemented

- Added a dedicated ESPN link/live writer using the existing `factsport_v2_espn_writer` Hyperdrive. It verifies the exact database and role before reading or writing.
- The writer has no Cloudflare Cron. It is POST-only and requires a bearer token. It defaults to `dryRun=true`; SQL writes occur only when the Cloudflare secret `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED` is explicitly set to `1`.
- Match links are proposed only for the same competition, exact normalized home/away order and a kickoff within three hours. The worker excludes ambiguous or cross-reused event IDs and uses conditional updates that leave the canonical V2 match ID and prediction references intact.
- Linked ESPN events provide preferred status and score values, plus parsed match events and stats. Missing scores remain unknown. A finished event without a complete score is ignored; a conflicting score on an already-final match is reported for review; a final match cannot regress to live or pre-match.
- Added a disabled Logic Apps Consumption template with sequential football-data.org schedule imports at 00:00 and 12:00 UTC, ESPN-only cup fixture imports after those calls, standings/scorers snapshots at 04:00 and 16:00 UTC, and one ESPN sync every minute. It spaces football-data.org requests by seven seconds. Secure bearer tokens and HTTP action inputs/outputs are secured. It must remain disabled until both existing Cloudflare schedule and competition snapshot Crons are retired.
- ESPN reconciliation uses the full 26-competition map read from legacy `main`, including the 18 cup/tournament feeds. A new protected importer fetches the legacy -3/+35 day range and plans only unmatched, unambiguous scheduled rows with `api_id=NULL`, `source='espn'`, and no scores. The importer defaults to dry-run; writes require a Worker secret and explicit `dryRun:false` request. A temporary guarded workflow grants only `INSERT(espn_id)` to the existing schedule writer and checks that score, status, settlement and delete privileges remain absent.
- The football-data.org staging import reached its nine requested codes after the deployment/backfill workflows were serialized around their rotating bearer secret: PD 30 fixtures, BL1 26, SA 29, FL1 17, CL 18, EC/WC/CLI zero eligible fixtures in the 21-day window. AFCON returned provider HTTP 400 and has been removed from FD requests pending provider code/entitlement confirmation; it remains in the ESPN map.
- Added an ephemeral CI preview workflow that deploys the ESPN Worker with writes disabled, runs it against staging, checks its aggregate response and deletes the Worker. The workflow YAML had an appended roadmap fragment that prevented job creation; the clean workflow is restored and now runs.

## Verification performed locally

- New focused ingestion tests passed 23/23; TypeScript typecheck passed.
- The full repository engine suite passed 339/339 on the prior checkpoint; the current cup-worker changes have focused coverage but still need exact-head CI.
- `node --check` passed for the ESPN cup and live-sync Workers; the Logic Apps JSON parses and `git diff --check` passes.
- Logic Apps template parsed as JSON and `git diff --check` passed.
- Wrangler bundled the new ESPN Worker in dry-run mode and confirmed the configured restricted Hyperdrive binding. Wrangler printed its `--dry-run: exiting now` completion line, then remained alive in the local proxy telemetry process; the session was interrupted after the completed bundle output.

## Not yet verified

- The temporary live writer deployed with writes disabled, but protected requests still return Cloudflare HTTP 500/1101. The 1101 indicates an uncaught Worker exception; cleanup succeeded. Outer request handling now converts escaped exceptions into sanitized responses, and the next preview captures Worker tail records. Rerun and inspect the trace before marking this gate passed. No ESPN candidate IDs, scores or events have been saved.
- The latest staging backfill reached nine football-data.org codes. Its former successful-but-partial result was fixed so unavailable imports fail the workflow. AFCON is treated as ESPN coverage until the provider endpoint is confirmed.
- The new ESPN cup importer has not yet completed its protected 26-feed dry run, and the narrow role-grant workflow has not yet passed against staging.
- Football-data.org live fallback for unmatched fixtures, final-score discrepancy receipts and standings refresh are not yet connected to Logic Apps.
- The Logic App has not been deployed. The Cloudflare fixture and competition snapshot Crons remain active; both must be retired before enabling Logic Apps to avoid duplicate runs.

## Next Media data gates

1. Run the ephemeral dry-run preview and verify exact database identity, provider coverage and aggregate proposals while confirming `writesPerformed=0`.
2. Pass the ESPN cup read-only staging preview and verify the insert-only privilege boundary.
3. Implement football-data.org unmatched live fallback and finished-score verification with safe discrepancy receipts. Standings/scorers snapshot code already exists and is included in the disabled Logic App schedule.
4. Exercise Logic Apps in staging, then remove both Cloudflare fixture and competition snapshot Crons and prove one scheduler owner.
5. Complete provider parity on representative upcoming/live/finished fixtures before continuing Media route, browser, rights, editor identity, recovery and rollback acceptance.

No production database, route, DNS, legacy service, production schedule, Azure workflow or external publication was changed by this source implementation. Staging football-data fixtures were imported; ESPN fixture and live writes remain gated.

## Protected staging verification — 2026-12-05

- The ESPN-only cup preview completed across all 18 legacy cup/tournament feeds using the corrected provider slugs and year-scoped requests. It planned 129 unmatched scheduled cup rows across eight active competitions, found no existing cup rows to match in this staging sample, and wrote zero rows. The exact database was `factsport_v2/factsport_v2_schedule_writer`; the temporary Worker was removed.
- The protected live-sync preview completed against `factsport_v2/factsport_v2_espn_writer`. It scanned 48 eligible fixtures across 16 competitions and proposed 21 unique one-to-one ESPN links. It proposed zero score/status/detail updates and zero review cases for this sample. `writesPerformed=0`; the temporary Worker was removed.
- The first live-sync attempts returned Cloudflare 1101. Fixed status-array filters alone did not resolve it; replacing the remaining dynamic league array filter with a fixed 26-competition allowlist resolved the runtime hang. Regression coverage now rejects dynamic SQL array filters in this Worker. Exact-head isolated verification passed on `8554bbbfac6058ed08b6205bb3f66120f5e5a5a6`; the protected live preview passed at the same head in run [47487851107](https://github.com/MketyDigital/Factsport/actions/runs/47487851107).
- This earlier preview did not include a linked live ESPN event. A later separately gated staging write linked the 21 reviewed fixtures. The currently documented run still does not prove propagation from an actively changing LIVE/HT/FT event or final-score disagreement review. The 129 cup rows remain proposals; the narrow insert privilege and write-enabled import remain unexercised.

## Remaining Media data and cutover gates

1. Review the 21 exact link proposals, then run a separately gated staging linking operation and verify stable match IDs and duplicate-ID protection.
2. Verify a representative live, halftime and finished ESPN event on a linked row, including match events/stats, score corrections, final-score disagreement review and idempotent replays.
3. Complete the narrow staging role-grant check and the explicitly write-enabled ESPN cup import in staging, then verify zero schedule/score/settlement privilege expansion.
4. Implement football-data.org live fallback for unmatched fixtures and finished-score verification receipts; standings/scorers snapshot code is already included in the disabled Logic App schedule.
5. Exercise the Logic App in staging, retire both existing Cloudflare schedule and competition snapshot Crons, and prove one scheduler owner before enabling the Logic App.
6. Complete remaining Media route, rights, editor identity, accessibility/performance, AdSense/legal/consent, recovery and rollback acceptance before any production cutover.


## Staging link write and idempotent replay — 2026-12-05

- After the 21 exact one-to-one candidates passed a separate preflight (zero ambiguous reviews, exact kickoff matches, and no provider errors), a one-time staging-only write applied all 21 ESPN links. The writer updated 21 fixture rows; the response counted 42 database write operations, reported no review cases or provider errors, and updated one existing finished-match detail payload. The then-current `scoreUpdates` field combined status and score changes, so it is not evidence that 21 numeric score values changed.
- The workflow was returned to read-only mode immediately after that run. A later protected replay against staging reported zero proposed links, zero status/score/detail changes, zero reviews, and zero writes. This confirms linked-row matching and the JSONB detail comparison are idempotent for this sample. A JSONB object-key ordering difference was found on the first replay and fixed with canonical JSON comparison.
- Worker counters now report status transitions separately from score-value changes. The workflow summary labels those metrics separately. Workflow run [47498922971](https://github.com/MketyDigital/Factsport/actions/runs/47498922971), including its read-only rerun at 09:16 UTC, passed with 48 fixtures across 16 competitions, zero proposed links/status/score/detail changes, zero review cases, and zero writes. It also confirmed 346/346 engine tests and removed the temporary Worker. The corresponding isolated verification run [47498923018](https://github.com/MketyDigital/Factsport/actions/runs/47498923018) passed.
- ESPN-only cup coverage remains preview-only: 129 rows across eight competitions are planned, with no inserts. No live/halftime transition sample has yet been observed on a linked fixture, so runtime parity for changing live scores and final-score discrepancy receipts remains open.
- Logic Apps remains disabled. Neither production schedule nor routes, DNS, legacy service, or production database was changed. Do not cut over until the remaining data, scheduler ownership, app acceptance, rights, accessibility/performance, ads/legal/consent, recovery, and rollback gates below are closed.

## Simple staging sync smoke — 2026-12-05

- Protected preview run [47571680564](https://github.com/MketyDigital/Factsport/actions/runs/47571680564) scanned 53 staging fixtures in 13 competitions. It proposed two exact-kickoff ESPN links and active ESPN status/score/detail changes with zero review cases or provider errors.
- The guarded one-time staging write applied both links. The response reported 11 status transitions, 10 numeric score-value changes, 9 detail payload updates, and 13 total write operations. An immediate read-only replay passed with zero remaining proposed changes, reviews, or writes. The temporary Worker was removed after verification.
- The run passed all 346 engine tests. The matching isolated verification workflow [47571680707](https://github.com/MketyDigital/Factsport/actions/runs/47571680707) also passed.
- This is an end-to-end staging test of the dual-source match sync. The Logic App template remains disabled. Cutover still requires an authenticated Azure context so the Logic App can be deployed and enabled while retiring the duplicate Cloudflare schedule/snapshot triggers in the same handoff. No production schedule or database was changed.

## Scheduler handoff checkpoint — 2026-12-05

- The one-time guarded staging write hook was removed from the live-sync preview workflow after the successful smoke. Commit `191dbeb5bbeb4b82e72fd99dfd2da6632d7e9595` restores the preview to read-only; workflow run [47574860983](https://github.com/MketyDigital/Factsport/actions/runs/47574860983) passed, including 346/346 engine tests and temporary Worker cleanup.
- That later preview found three fresh status/detail differences, zero score changes, zero new links, zero reviews and zero writes. These are new provider deltas after the earlier immediate zero-diff replay; no write occurred in this later run.
- Staging sync smoke is complete. The next task is to deploy the Logic App and hand scheduler ownership from the existing Cloudflare schedule/snapshot triggers to Logic Apps. The checked-in Logic App template is staging-specific and disabled. The current execution environment has no Azure CLI/session; the Azure browser sign-in request was declined, so no Logic App deployment, scheduler change or production cutover occurred.


## Competition snapshots and current Cloud Shell handoff — 2026-12-06

- Staging setup workflow [47629074002](https://github.com/MketyDigital/Factsport/actions/runs/47629074002) passed. It verified the existing Azure PostgreSQL `factsport_v2` target, created a separate `factsport_v2_competition_app` login/Hyperdrive with restricted standings/scorers writes, verified it cannot update or delete matches, and removed its temporary admin-backed provisioner.
- The atomic staging refresh wrote 96 standings rows and 60 scorer rows for PL, PD, BL1, SA, FL1 and CL; Champions League standings are not supported by the current Football-data.org plan, while scorer snapshots were available. No production data, public routes or DNS changed.
- Dedicated competition Hyperdrive ID `997af5a47d204b4fadf8f669bd7287c0` is now pinned in `wrangler.factsport-competition-sync.jsonc`. Its Cloudflare Cron and the existing schedule-worker Cron remain active while Azure Logic Apps is still disabled.
- The owner confirmed Azure Cloud Shell is already available/authenticated and asked to use that path instead of browser sign-in. The next action is a staging-only Logic App deployment/test from Cloud Shell. Keep it disabled until the one-time Worker tokens are securely provisioned; then retire the two duplicate Cloudflare Crons and enable the Logic App together, monitor several cycles, and prove stable fixture/score freshness before any production cutover.
- Admin authorization remains exact issuer+subject mapping plus an active explicit Factsport Media role; an Entra account without a mapped Factsport identity and membership remains denied. Do not add email/domain allowlists.


## Azure Cloud Shell staging scheduler handoff — 2026-12-06

- The owner ran the Cloud Shell setup from an ephemeral session. The first attempt from `~` failed because it was outside the repository; the repository was then cloned to a temporary directory and the script completed.
- Cloud Shell deployed the four staging Workers, rotated their bearer secrets, and passed protected preflight checks: schedule writer verified with 80 Premier League rows; competition writer verified with 96 standings and 60 scorer rows; ESPN live preview scanned 53 fixtures with `dryRun=true` and zero writes; Europa League cup preview passed with `dryRun=true`, zero writes and zero provider errors.
- ARM deployment of `la-factsport-media-sports-sync-staging` succeeded in the existing `rg-factsport-v2-staging` resource group. After the owner typed the explicit staging handoff, the schedule and competition Cloudflare Crons were retired, the Logic App was enabled, and its first run completed successfully.
- No production routes or DNS were changed. The two Wrangler configs now omit their old Cron triggers so future deployments preserve Azure Logic Apps as the single staging scheduler. The Cloud Shell script creates temporary Cron-enabled config copies only while preserving existing scheduling during preflight; it removes those triggers at handoff and restores them if the first Logic App run fails.
- The shell output showed no worker tokens. Tokens are generated per run, installed as Cloudflare Worker secrets and passed to Azure using the ARM deployment-parameters schema with secureString template parameters.
- Next: observe multiple scheduled Logic App cycles and current match freshness, then complete public Media runtime, rights/social/editorial, AdSense and production route/rollback acceptance before the public cutover.


## Single-scheduler API verification — 2026-12-06

- A path-triggered legacy GitHub workflow was found that still expected the schedule-worker Cron and could recreate it after the handoff. It has been replaced by a Cloudflare schedule-ownership guard that never deploys Workers or rotates secrets.
- The guard now uses Cloudflare's Worker Schedules API to set the schedule arrays to empty for both `factsport-v2-schedule-sync` and `factsport-v2-competition-sync`, then reads both back and requires zero schedules. Workflow [47635996121](https://github.com/MketyDigital/Factsport/actions/runs/47635996121) passed and verified both lists empty. The existing Logic App remains enabled; no code, secrets, database rows, public routes or DNS were changed by this guard.
- Workflow credentials prefer `CLOUDFLARE_API_TOKEN_2` when available and fall back to the established `CLOUDFLARE_KEY` if the preferred secret is absent. No secret value is logged.
- Isolated CI also now asserts that the competition Worker has no Cron and the staging Logic App owns the snapshot schedule. The one-time Cloud Shell setup script refuses to run again after the Logic App is already enabled and restores Cron arrays explicitly if its initial cutover fails.


## Current staging state — 2026-12-06 (supersedes earlier pre-handoff status above)

- The owner completed the Cloud Shell handoff: four staging Workers deployed, protected preflight passed (80 Premier League rows; 96 standings and 60 scorer rows; 53 ESPN fixtures in dry-run; cup preview had zero provider errors), the staging Logic App was enabled, and its first run succeeded.
- The two schedule arrays were then checked through the Cloudflare API and both were empty; guard workflow [47635996121](https://github.com/MketyDigital/Factsport/actions/runs/47635996121) passed. The Azure Logic App is the only staging schedule owner. Further cycle/freshness observation is still required.
- Staging DB migration verification confirmed all 55 migrations (versions 0–54) already applied, with zero pending. The temporary migration Worker was removed.
- The separate `factsport_v2_social_dispatcher_app` LOGIN and `factsport-v2-social-dispatcher-postgres` Hyperdrive were provisioned and verified. The identity cannot read or change matches and cannot access Prediction or editorial articles. Hyperdrive ID: `89c43aacdd1f472d90f47514b079ba86`.
- The staging application now binds that Hyperdrive only after API verification of its exact database, login, TLS and cache settings. App staging run [47639968200](https://github.com/MketyDigital/Factsport/actions/runs/47639968200) passed regression/type checks, native Cloudflare build, deny-by-default route probes, database preflight, protected Media routes, and a browser audit with 40 captures and zero serious Axe findings.
- Social provider credentials/readiness flags and the social publishing Logic App remain disabled. No social post was sent.
- These results are staging evidence only. Live status transitions on linked rows, cup fixture writes, multiple scheduled cycles, external social delivery, remaining owner/legal/rights/recovery gates, and production rollback/cutover acceptance remain open.
