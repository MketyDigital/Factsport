# M138 — Dual-source results and accessibility recheck

Date: 2026-12-06
Branch: `refactor/factsport-v2`
Scope: next staging-only increment after M137; this note supersedes M137 where the refreshed audit disagrees.

## New user-provided Azure evidence

- The sampled Logic App run completed `Run_ESPN_live_sync` successfully. The competition snapshot branch also succeeded when due; schedule and cup fixture branches were skipped on that sampled minute. This establishes workflow/action success, not provider row counts or live-to-finished transitions.
- The Azure screenshot predates the new football-data result action; that action is not yet installed in the enabled staging Logic App.

## Refreshed browser audit

- The fresh same-head browser rerun captured 40 states. It reported five serious axe `color-contrast` findings, superseding the earlier zero-finding result in M137.
- Findings were the `FT` marker in the light-background compact match card and the score separator/`FT` marker on the dark Goal Rush ticker. Their foreground colors have been darkened/lightened for contrast. Exact-head staging browser audit must pass before acceptance.

## Prepared dual-source result sync (staging only)

- The protected `football-data-result-sync` route is attached to the existing persistent ESPN Worker and its restricted `factsport_v2_espn_writer` Hyperdrive identity. It authenticates with the current ESPN writer bearer token; it requires the existing explicit `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED=1` safety flag and `dryRun:false` before making writes.
- It queries football-data.org's current match window, joins only by exact existing `matches.api_id` where `source='football-data'`, keeps ESPN as the preferred live source for linked fixtures, permits safe fallback for eligible unlinked fixtures, refuses settled-match writes and potential score regressions, and records final-score disagreements in a restricted review table. It does not fuzzy-match, create fixture rows, rewrite match identity, settle predictions, or publish social posts.
- Migration 0055, focused tests, a persistent-worker staging deploy workflow, an Azure Logic Apps action every five minutes, and an ephemeral Cloud Shell patch helper are prepared. These require exact-head CI/deploy and an authenticated staging smoke before claiming completion.
- The Logic Apps patch helper updates only the staging workflow definition using ARM PATCH, verifies existing actions remain and secures HTTP inputs/outputs, preserves the current bearer parameters, and restores the prior definition if its post-update check fails.

## Local verification

- `npm run test:engine`: 355/355 passing.
- `npm run typecheck`: passed.
- `node --check workers/factsport-espn-live-sync.mjs`, `bash -n` for the Cloud Shell patch helper, and `git diff --check`: passed.
- `npm run build:vinext`: passed. Vinext emitted its existing non-fatal migration and import-optimization warnings.

## Still required

1. Push the reviewed change and wait for migration, isolated database verification, staging app audit, and persistent staging Worker deploy workflows.
2. Apply the staging-only Cloud Shell patch to add the new result action, then verify successful sanitized action output, provider coverage, freshness, and any review cases.
3. Repeat browser audit and resolve any remaining findings.
4. Close remaining Media acceptance gates: real Entra issuer/subject and distinct editorial roles, rights/public-content review, AdSense owner approval and legal/consent, database restore rehearsal, route isolation and rollback rehearsal.

No production database, scheduler, application route, domain, DNS, social destination, or public content changed. Production remains paused; keep the existing Prediction service and `predict.factsport.com` intact.
