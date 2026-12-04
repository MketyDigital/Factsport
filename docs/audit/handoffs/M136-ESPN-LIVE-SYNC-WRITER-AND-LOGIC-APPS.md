# M136 — ESPN live-sync writer and Logic Apps staging orchestration

Date: 2026-12-04  
Branch: `refactor/factsport-v2`  
Status: source and local checks complete; football-data staging imports have been exercised; ESPN live-sync dry-run still fails and no ESPN live-data writes or Logic App deployment have occurred.

## Implemented

- Added a dedicated ESPN link/live writer using the existing `factsport_v2_espn_writer` Hyperdrive. It verifies the exact database and role before reading or writing.
- The writer has no Cloudflare Cron. It is POST-only and requires a bearer token. It defaults to `dryRun=true`; SQL writes occur only when the Cloudflare secret `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED` is explicitly set to `1`.
- Match links are proposed only for the same competition, exact normalized home/away order and a kickoff within three hours. The worker excludes ambiguous or cross-reused event IDs and uses conditional updates that leave the canonical V2 match ID and prediction references intact.
- Linked ESPN events provide preferred status and score values, plus parsed match events and stats. Missing scores remain unknown. A finished event without a complete score is ignored; a conflicting score on an already-final match is reported for review; a final match cannot regress to live or pre-match.
- Added a disabled Logic Apps Consumption template with sequential football-data.org schedule imports at 00:00 and 12:00 UTC, ESPN-only cup fixture imports after those calls, standings/scorers snapshots at 04:00 and 16:00 UTC, and one ESPN sync every minute. It spaces football-data.org requests by seven seconds. Secure bearer tokens and HTTP action inputs/outputs are secured. It must remain disabled until both existing Cloudflare schedule and competition snapshot Crons are retired.
- ESPN reconciliation uses the full 26-competition map read from legacy `main`, including the 18 cup/tournament feeds. A new protected importer fetches the legacy -3/+35 day range and plans only unmatched, unambiguous scheduled rows with `api_id=NULL`, `source='espn'`, and no scores. The importer defaults to dry-run; writes require a Worker secret and explicit `dryRun:false` request. A temporary guarded workflow grants only `INSERT(espn_id)` to the existing schedule writer and checks that score, status, settlement and delete privileges remain absent.
- The football-data.org staging import reached its nine requested codes after the deployment/backfill workflows were serialized around their rotating bearer secret: PD 30 fixtures, BL1 26, SA 29, FL1 17, CL 18, EC/WC/CLI zero eligible fixtures in the 21-day window. AFCON returned provider HTTP 400 and has been removed from FD requests pending provider code/entitlement confirmation; it remains in the ESPN map.
- Added an ephemeral CI preview workflow that deploys the ESPN Worker with writes disabled, runs it against staging, checks its aggregate response and deletes the Worker. It does not link the 20 previously reported sample candidates.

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
