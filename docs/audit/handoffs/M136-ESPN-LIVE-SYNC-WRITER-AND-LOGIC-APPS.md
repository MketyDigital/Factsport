# M136 — ESPN live-sync writer and Logic Apps staging orchestration

Date: 2026-12-04  
Branch: `refactor/factsport-v2`  
Status: source and local checks complete; staging schedule import has been exercised; ESPN writer dry-run still fails and no ESPN database writes or Logic App deployment have occurred.

## Implemented

- Added a dedicated ESPN link/live writer using the existing `factsport_v2_espn_writer` Hyperdrive. It verifies the exact database and role before reading or writing.
- The writer has no Cloudflare Cron. It is POST-only and requires a bearer token. It defaults to `dryRun=true`; SQL writes occur only when the Cloudflare secret `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED` is explicitly set to `1`.
- Match links are proposed only for the same competition, exact normalized home/away order and a kickoff within three hours. The worker excludes ambiguous or cross-reused event IDs and uses conditional updates that leave the canonical V2 match ID and prediction references intact.
- Linked ESPN events provide preferred status and score values, plus parsed match events and stats. Missing scores remain unknown. A finished event without a complete score is ignored; a conflicting score on an already-final match is reported for review; a final match cannot regress to live or pre-match.
- Added a disabled Logic Apps Consumption template with sequential football-data.org schedule imports at 00:00 and 12:00 UTC, standings/scorers snapshots at 04:00 and 16:00 UTC, and ESPN sync every minute. Secure bearer tokens are in headers and HTTP action inputs/outputs are marked secure. It must remain disabled until both existing Cloudflare schedule and competition snapshot Crons are retired.
- ESPN reconciliation and read-only previews include Euros, World Cup, Copa America and AFCON. The football-data.org staging import successfully reached its nine requested codes after the schedule deployment and backfill were serialized around their shared rotating bearer secret: PD 30 fixtures, BL1 26, SA 29, FL1 17, CL 18, EC/WC/CLI zero eligible fixtures in the 21-day window. AFCON returned provider HTTP 400 and has been removed from football-data.org requests pending code/entitlement confirmation; ESPN-only fixture insertion is still missing.
- Added an ephemeral CI preview workflow that deploys the ESPN Worker with writes disabled, runs it against staging, checks its aggregate response and deletes the Worker. It does not link the 20 previously reported sample candidates.

## Verification performed locally

- New focused ESPN writer tests passed 8/8 before later orchestration assertions were added.
- Full repository engine suite passed 336/336 after international coverage and orchestration tests were added.
- `node --check` passed for the writer, schedule sync and both ESPN preview Workers.
- Logic Apps template parsed as JSON and `git diff --check` passed.
- Wrangler bundled the new ESPN Worker in dry-run mode and confirmed the configured restricted Hyperdrive binding. Wrangler printed its `--dry-run: exiting now` completion line, then remained alive in the local proxy telemetry process; the session was interrupted after the completed bundle output.

## Not yet verified

- The temporary writer deployed with writes disabled, but its first protected dry run failed. The response showed two early Cloudflare 404/1042 deployment-propagation responses followed by HTTP 500/1101 Worker exceptions. Cleanup succeeded. The handler now catches client setup and close failures; rerun and inspect Worker exception logs before marking this gate passed. No ESPN candidate IDs, scores or events have been saved by this implementation.
- The latest staging backfill reached nine football-data.org codes. Its former successful-but-partial result was fixed so unavailable imports fail the workflow. AFCON is treated as ESPN coverage until the provider endpoint is confirmed.
- ESPN-only competitions outside the football-data.org coverage list still need their own protected fixture importer and insertion-only role.
- Football-data.org live fallback for unmatched fixtures, final-score discrepancy receipts and standings refresh are not yet connected to Logic Apps.
- The Logic App has not been deployed. The current Cloudflare twice-daily fixture Cron remains active; it must be retired before enabling Logic Apps as fixture scheduler to avoid duplicate runs.

## Next Media data gates

1. Run the ephemeral dry-run preview and verify exact database identity, provider coverage and aggregate proposals while confirming `writesPerformed=0`.
2. Implement and test ESPN-only competition fixture import with an insertion-only role that cannot alter scores, settlements or existing schedule identity.
3. Implement ESPN-only competition fixture insertion under a dedicated insert-only role, plus football-data.org unmatched live fallback and finished-score verification with safe discrepancy receipts. Standings/scorers snapshot code already exists and is included in the disabled Logic App schedule.
4. Exercise the disabled Logic Apps workflow in staging, then remove both Cloudflare fixture and competition snapshot Crons and test one Logic Apps scheduler owner.
5. Complete provider parity on representative upcoming/live/finished fixtures before continuing Media route, browser, rights, editor identity, recovery and rollback acceptance.

No production database, route, DNS, legacy service, schedule, Azure workflow or external publication was changed by this source implementation.
