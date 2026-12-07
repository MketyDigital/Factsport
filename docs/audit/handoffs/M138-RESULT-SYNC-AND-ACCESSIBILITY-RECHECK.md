# M138 — Dual-source results and accessibility recheck

Date: 2026-12-07
Branch: `refactor/factsport-v2`
Scope: source and historical staging evidence after M137; this note supersedes M137 where the refreshed audit disagrees.

## Owner sequencing correction — 2026-12-07

Complete the full Media implementation and legacy-parity review before any further staging deployment, Media migration, or scheduler change. The previous staging runs and applied migrations are historical evidence only. Once source work and release checks are complete, perform one coordinated staging verification/cutover sequence for the whole Media release. No production cutover is implied by this staging plan.

## Source fixes made while continuing the parity audit

- Match tabs and FanZone chat now treat a match as finished only when ESPN/database state contains an explicit terminal status. Removed the legacy four-hour-from-kickoff heuristic that could hide standings or stop chat during a delayed/still-running match.
- The football-data final-result route now accepts only its dedicated `FACTSPORT_ESPN_RESULT_SYNC_TOKEN`; the broader ESPN live-writer token cannot invoke the result endpoint.
- `/admin/results-review` now requires the `media_admin` capability and its navigation link is visible only to that role. Identity remains linked by verified Entra issuer+subject and explicit database membership.
- Unlinked Football-data match pages now refresh their canonical PostgreSQL snapshot every five minutes, with a 60-second edge cache and an explicit delayed-feed label. ESPN-linked pages keep the separate ESPN-first three-second live polling path.
- The canonical match reader now includes the fixture source needed to select that unlinked Football-data polling path.
- The match-data adapter preserves absent scores as `null`; it no longer fabricates nested 0–0 values.
- Tournament pages now derive live/upcoming/completed/unconfirmed labels from stored match statuses, show fixture-year metadata from returned dates, request up to 1,000 records, expose an empty state, and remove an unverified universal tie-breaker claim.
- The complete local engine suite passed 379/379. TypeScript and the Vinext production build passed; the build still emits existing middleware, icon-optimization, large-chunk and sourcemap warnings. These are source checks only and do not constitute a staging deployment or release acceptance.

## New user-provided Azure evidence

- The sampled Logic App run completed `Run_ESPN_live_sync` successfully. The competition snapshot branch also succeeded when due; schedule and cup fixture branches were skipped on that sampled minute. This establishes workflow/action success, not provider row counts or live-to-finished transitions.
- The Azure screenshot predates the new football-data result action; that action is not yet installed in the enabled staging Logic App.

## Refreshed browser audit

- The fresh same-head browser rerun captured 40 states. It reported five serious axe `color-contrast` findings, superseding the earlier zero-finding result in M137.
- Findings were the `FT` marker in the light-background compact match card and the score separator/`FT` marker on the dark Goal Rush ticker. Their foreground colors have been darkened/lightened for contrast. Exact-head staging browser audit must pass before acceptance.

## Prepared dual-source result sync (staging only)

- The protected `football-data-result-sync` route is attached to the existing persistent ESPN Worker and its restricted `factsport_v2_espn_writer` Hyperdrive identity. It requires its own `FACTSPORT_ESPN_RESULT_SYNC_TOKEN`; the ESPN live-sync token is not accepted by this route. Writes also require the existing explicit `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED=1` safety flag and `dryRun:false`.
- It queries football-data.org's current match window and joins only by exact existing `matches.api_id` where `source='football-data'`. Current code ignores FD live updates for ESPN-linked fixtures; it can update eligible unlinked FD live fixtures, refuses settled-match writes and possible score regressions, and records linked final-score disagreements in a restricted review table. It does not fuzzy-match, create fixture rows, rewrite match identity, settle predictions, update standings, or publish social posts.
- Migration 0055, focused tests and the persistent-worker staging deploy workflow are present. The result sync is not scheduled yet: Azure rejected ARM PATCH with `PatchWorkflowPropertiesNotSupported` before changing the existing workflow. The replacement approach stages a separate five-minute result-only Logic App, so it does not need to patch or rotate the existing workflow's write-only parameters.
- Legacy `app/api/sync-fd/route.ts` also refreshed standings from football-data.org with ESPN fallback, approximately every 30 minutes and when leagues were missing or match status changed. The existing staging Logic App already has a half-hourly `Competition_snapshots_due` branch; the user-provided run shows this branch succeeding. Keep using that established schedule rather than adding a duplicate Logic App.
- The legacy scheduler also invoked `/api/settle` as a separate task. Its old orchestration did not establish safe `sync FT -> verify/finalize -> settle` ordering. V2 result sync intentionally does not settle predictions; prediction settlement must remain an explicitly sequenced, idempotent Prediction job and is not covered by this Media result action.

## Owner-confirmed final-score and fast-live policy — implementation pushed

- ESPN remains the source for the fast public live view: linked matches are fetched from ESPN through the canonical same-origin route, edge-cached for three seconds while live, with client polling at three seconds. A stored `FT` snapshot no longer prevents the first ESPN fetch from checking whether the provider still reports LIVE.
- Football-data updates never change an ESPN-linked match's live status or score. For an ESPN-linked match, a final correction is eligible only when ESPN's stored row is explicitly confirmed full-time with a complete score, Football-data reports `FINISHED`/`AWARDED` with a complete `score.fullTime`, and the same Football-data final is observed twice at least four minutes apart.
- If those verified final scores differ, the transaction changes only the two score values plus internal result-provenance metadata and writes a private admin review case atomically. It does not change match status, events, stats, identity, or Prediction rows. If scores match, the match row is not written. The fast viewer then serves the verified Football-data score as the final result.
- Added migration 0056 for final-result provenance and persisted confirmation candidates, plus an editorial-review-only queue at `/admin/results-review`.
- The checked-in main staging Logic App template schedules competition snapshots every 30 minutes, and the result-only template specifies a five-minute cadence. The active staging workflow has not been updated to call that result job. Stage the full Media release together after source completion; include the result job and verify it before calling dual-source sync complete. The separate Prediction settlement path remains out of this Media writer.
- The competition worker now keeps Football-data first for validated tables and falls back to complete ESPN standings for PL, PD, BL1, SA, FL1 and CL if Football-data is unavailable or invalid. ESPN team IDs are namespaced, remote logos are discarded, and incomplete tables are rejected so the last good snapshot remains intact. The existing Logic App continues calling this same worker on its half-hourly branch; no second standings scheduler was added. The worker's independent database login has no UPDATE or DELETE privilege on `matches`.
- This implementation is pushed on the staging branch. Migration 0056 applied successfully to the staging database (the action returned 57 migrations, versions 0–56); its workflow then failed only because a stale assertion expected 56/0–55. The guard now derives the expected count from the generated bundle. The Worker deploy was skipped on the first push because the same early CI run stopped at TypeScript verification after the generated bundle transfer was truncated; the complete bundle has since been restored and exact-head isolated verification/build have passed.
- The existing enabled ESPN/schedule Logic App remains unchanged and continues to own the competition half-hour cadence. The standalone five-minute Football-data result Logic App is still pending the Cloud Shell helper. That helper deploys the updated competition worker and performs a read-only dry-run, without altering the existing Logic App's hidden credentials or schedule.

## Local verification

- `npm run test:engine`: 363/363 passed before the duplicate competition-scheduler template was removed; focused engine tests and the full suite are rerun for this continuation.
- `npm run typecheck`: passed.
- `node --check workers/factsport-espn-live-sync.mjs`, `bash -n` for the Cloud Shell patch helper, and `git diff --check`: passed.
- `npm run build:vinext`: passed. Vinext emitted its existing non-fatal migration and import-optimization warnings.

## Exact-head staging verification

- Corrected remote commit `4411442e46c22b279772c233f762c6c381cafdbd` passed all eight triggered Actions workflows: disposable PostgreSQL migration verification, isolated verification, staging migration apply, app staging/preflight, native vinext build, ESPN preview, cup-fixture preview, and the dedicated result-writer staging deploy.
- The staging migration ledger reports 56 migrations, versions 0–55, and zero pending migrations. Migration 0055 is present in `factsport_v2`.
- The persistent result Worker deployed and its protected read-only ESPN preview passed. The app staging run passed route-security checks and its refreshed 40-state browser audit reported zero serious axe findings.
- The latest sanitized sports-data probe shows 354 matches, six competitions, two live and twelve finished rows, seven source-updated rows within six hours, and latest source update 36 seconds old. `providers_total` is still 1, with 210 rows older than 24 hours and 209 scheduled rows overdue; the new football-data result action has not run yet.

## Still required

1. Complete all Media source and legacy feature-parity work before staging, including the five-minute Football-data result action, provider coverage/linking, match center, AI editorial, newsroom/social, player/studio, standings/tournament views and public share previews.
2. At the single consolidated staging event, verify the protected result-writer dry run, Logic App action receipt/cadence, dual-provider link coverage, match transitions, final-score review cases, provider freshness and table freshness. Never expose action inputs or outputs.
3. Keep Prediction settlement outside the Media result action. Verify the existing Prediction settlement owner, idempotency and ordering before changing its scheduler.
4. Repeat browser review across all Media routes and resolve remaining responsive, accessibility, performance and crawler findings.
5. Close remaining Media acceptance gates: real Entra issuer/subject and distinct editorial roles, rights/public-content review, AdSense owner approval and legal/consent, database restore rehearsal, route isolation and rollback rehearsal.

No production database, scheduler, application route, domain, DNS, social destination, or public content changed. Production remains paused; keep the existing Prediction service and `predict.factsport.com` intact.
