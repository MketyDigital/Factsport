# M136 — ESPN live-sync writer and Logic Apps staging orchestration

Date: 2026-12-04  
Branch: `refactor/factsport-v2`  
Status: source implementation and local verification complete; staging Worker preview, score writes, and Logic App deployment are pending.

## Implemented

- Added a dedicated ESPN link/live writer using the existing `factsport_v2_espn_writer` Hyperdrive. It verifies the exact database and role before reading or writing.
- The writer has no Cloudflare Cron. It is POST-only and requires a bearer token. It defaults to `dryRun=true`; SQL writes occur only when the Cloudflare secret `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED` is explicitly set to `1`.
- Match links are proposed only for the same competition, exact normalized home/away order and a kickoff within three hours. The worker excludes ambiguous or cross-reused event IDs and uses conditional updates that leave the canonical V2 match ID and prediction references intact.
- Linked ESPN events provide preferred status and score values, plus parsed match events and stats. Missing scores remain unknown. A finished event without a complete score is ignored; a conflicting score on an already-final match is reported for review; a final match cannot regress to live or pre-match.
- Added a disabled Logic Apps Consumption template with sequential football-data.org schedule imports at 00:00 and 12:00 UTC and ESPN sync every minute. Secure bearer tokens are in headers and HTTP action inputs/outputs are marked secure. The existing Cloudflare schedule Cron is intentionally not removed while this workflow remains disabled.
- Expanded the football-data.org schedule configuration from six to ten competitions, including Euros, World Cup, Copa America and AFCON. ESPN live reconciliation and the read-only previews now include those same international competitions.
- Added an ephemeral CI preview workflow that deploys the ESPN Worker with writes disabled, runs it against staging, checks its aggregate response and deletes the Worker. It does not link the 20 previously reported sample candidates.

## Verification performed locally

- New focused ESPN writer tests passed 8/8 before later orchestration assertions were added.
- Full repository engine suite passed 336/336 after international coverage and orchestration tests were added.
- `node --check` passed for the writer, schedule sync and both ESPN preview Workers.
- Logic Apps template parsed as JSON and `git diff --check` passed.
- Wrangler bundled the new ESPN Worker in dry-run mode and confirmed the configured restricted Hyperdrive binding. Wrangler printed its `--dry-run: exiting now` completion line, then remained alive in the local proxy telemetry process; the session was interrupted after the completed bundle output.

## Not yet verified

- The writer has not been deployed or executed against staging in either dry-run or write mode. No ESPN candidate IDs, scores or events have been saved by this implementation.
- The expanded ten-competition football-data.org import has not yet been run; provider-tier access may differ by competition.
- ESPN-only competitions outside the football-data.org coverage list still need their own protected fixture importer and insertion-only role.
- Football-data.org live fallback for unmatched fixtures, final-score discrepancy receipts and standings refresh are not yet connected to Logic Apps.
- The Logic App has not been deployed. The current Cloudflare twice-daily fixture Cron remains active; it must be retired before enabling Logic Apps as fixture scheduler to avoid duplicate runs.

## Next Media data gates

1. Run the ephemeral dry-run preview and verify exact database identity, provider coverage and aggregate proposals while confirming `writesPerformed=0`.
2. Implement and test ESPN-only competition fixture import with an insertion-only role that cannot alter scores, settlements or existing schedule identity.
3. Implement football-data.org unmatched live fallback, finished-score verification and safe discrepancy receipts; add validated standings refresh with atomic snapshot replacement.
4. Exercise the disabled Logic Apps workflow in staging, then remove the Cloudflare fixture Cron and test a single Logic Apps scheduler owner.
5. Complete provider parity on representative upcoming/live/finished fixtures before continuing Media route, browser, rights, editor identity, recovery and rollback acceptance.

No production database, route, DNS, legacy service, schedule, Azure workflow or external publication was changed by this source implementation.
