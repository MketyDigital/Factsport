# M181 — Media scheduler and result lookup recovery (source proposal)

Date: 2026-12-11
Baseline: c77086e6b45d114a1e44b8ac860aa2a6bb517efb
Status: source proposal only; no Azure or production action performed. Full CI and protected runtime acceptance remain required.

## Findings
- M180 is the latest staging checkpoint: 354 matches, six populated competitions, 227 overdue FD-unlinked scheduled fixtures. The last exact-code staging passed with attribution restored. The owner supplied Azure action receipts on 2026-12-11; see the follow-up below.
- The sports Logic App evaluated three due conditions with separate utcNow() calls after network operations and waits. A minute boundary can skip the result, twice-daily fixture, or half-hourly standings window even when the workflow succeeds. This patch captures one run-start timestamp and uses it consistently. Standings can still run after a failed schedule branch; the existing serial workflow, Football-data request spacing, no-retry guards and ESPN-success result dependency are preserved. This does not guarantee catch-up if Azure skips an entire recurrence.
- The FD result writer used sql.join, which is not the Postgres.js IN-list builder. Replace it with the supported parameterized sql(chunk) form, retaining the canonical source and exact API ID filters, 100-ID batches, and all score/settlement safeguards. The 45-day/500-row bound can also fail closed on large responses; inspect protected provider receipts before redesigning the backfill.

## Next acceptance
1. Run the existing read-only receipt inspector before making Azure changes. Verify actual per-action outcomes, secure I/O, cadence and provider coverage, not only workflow success. Keep existing single sports Logic App; never rerun the original one-time setup.
2. Review this source patch and pass full CI. Deploy only the reviewed staging writer and update the same sports Logic App definition using existing secure parameters. Verify real action receipts and no duplicate scheduler, then observe fixture, snapshot and final-result cycles.
3. Re-run protected preflight; verify exact links, current fixtures, LIVE/HT/FT, two separated FD final observations, manual disagreement review and no settled-row mutations. Azure primary stays off until live-room evidence and DO fallback/recovery pass.
4. Complete real Entra/admin role journeys, editorial/rights, AI draft-only validation, social controlled receipt, player/studio/community parity, performance/crawler/AdSense/legal/consent, V2 PITR and route/rollback rehearsal. Media first, TV second, Prediction third; preserve existing Predict production host. No production cutover authorized.

## Staging authentication routing follow-up

Source review found the staging middleware required an ephemeral CI header for the exact Azure live-ingest, AI generation and social dispatch routes, even though their handlers use separate dedicated bearer tokens. The same middleware recognized a Media Entra session for /admin pages, but not the Media admin API handlers. The proposed correction allows only the explicit POST automation paths with a Bearer header and the known Media admin API methods/routes with a Media session cookie; each handler still performs its existing token/session/role check and same-origin write checks. The private Predict host denies these paths. No general internal/admin prefix exemption, public staging access, secret rotation or provider enablement is added. Real negative and positive staging probes remain mandatory.

## 2026-12-11 — Owner Cloud Shell receipt and source validation

- The active staging sports Logic App is Enabled in westus. Ten workflow runs between 06:56 and 07:05 UTC succeeded, and the sampled ESPN live action returned OK. The inspector reported `footballDataFinalAction:false` and `finalResultIOProtected:false`: the active definition is outdated, and the new result action is not scheduled. Fixture/snapshot actions were skipped in the sampled runs; this is not proof of feed success or of permanent refresh failure. No Azure mutation was reported.
- The owner ran the M181 regression suite at the prior review head: 443 of 444 passed. The existing ESPN scheduler contract test still expected an empty ESPN dependency and the old success-only standings dependency. Both assertions are updated to explicitly enforce the new graph; security, quota, and serial execution assertions remain unchanged. TypeScript and build did not execute after the failed test.
- Source-only checks now run in GitHub Actions for Media recovery branches and V2 PRs, without Azure/Cloudflare credentials or deployment. Reserve Cloud Shell for actual Azure operations. Source review must pass before merging and updating the active scheduler.

## Secure scheduler credential recovery

Owner's Azure inspection confirmed four existing secure parameters are configured but their values are not returned, and footballDataResultToken is absent. M181 merged as 16a2552f16266ebf7e0aefd0da2f736ff7e59e44; isolated verification, native build, persistent writer deployment and both read-only writer previews passed. Full application staging was skipped by its explicit trigger guard.

If original credentials are unavailable, use `bash infra/azure/recover-media-sports-staging-cloudshell.sh` from the updated branch. This is the cross-cloud credential synchronization step, not a code deployment. It verifies existing staging origins and no Cron, validates the ARM template, pauses and drains the old scheduler, rotates only five bearer tokens, deploys the existing app disabled, probes each authenticated writer without data writes, and enables only after all checks pass. The owner must supply a scoped Cloudflare Workers Scripts Write API token and account ID privately in Cloud Shell. Never print or share secrets. On failure after disabling, inspect state and rerun the recovery after fixing the error; do not run the historical provisioning script or enable an unmatched scheduler. Live provider and Azure acceptance still required.

### Repository-secret handoff

The Cloud Shell helper no longer requests Cloudflare credentials. It dispatches the existing V2 staging workflow in isolated preflight/rotation modes; the job uses `CLOUDFLARE_ID` and `CLOUDFLARE_API_TOKEN_2` (fallback `CLOUDFLARE_KEY`). The helper supplies only a short-lived encrypted GitHub secret containing freshly generated scheduler bearer tokens, deletes it after synchronization, and performs Azure ARM work locally. A GitHub CLI login with repository workflow/secret administration permissions is required. No production changes, application deployment or Cloudflare Cron changes occur in recovery mode.

### 2026-12-11 — Cup Worker identity collision

Recovery preflight run [48740539448](https://github.com/MketyDigital/Factsport/actions/runs/48740539448) authenticated with repository Cloudflare credentials and verified schedule and ESPN Workers, then failed on HTTP 404 for the persistent cup Worker's schedules. The cup preview workflow deployed and deleted the same named Worker as the persistent scheduler target. Its preview now uses a run/attempt-specific identity for deploy, token, requests, tail and cleanup. Recovery distinguishes a missing cup Worker using its settings endpoint; only that exact missing staging target can be restored, in the rotation phase after Azure is paused, after verifying its schedule Hyperdrive and no-Cron configuration. Other unexpected missing Workers remain blockers. No Azure mutation occurred in the failed preflight. Full cross-cloud acceptance remains open.

### First-deploy visibility failure

The owner completed GitHub preflight [48741582598](https://github.com/MketyDigital/Factsport/actions/runs/48741582598), disabled/drained the Azure Logic App and dispatched rotation [48741709197](https://github.com/MketyDigital/Factsport/actions/runs/48741709197). Wrangler uploaded the persistent cup Worker, then returned Cloudflare 10007 during the Worker-resource read. The job stopped before the five bearer updates; the Azure scheduler remains disabled according to the helper. This matches the first-upload visibility failure described in [workers-sdk #17069](https://github.com/cloudflare/workers-sdk/issues/17069). A bounded retry and explicit endpoint verification now precede rotation. The explicit staging-only [recover-cup] push job checks and repairs the cup route without changing scheduler credentials or write gates. No Azure action is performed by GitHub. Resume the coordinated recovery only after the cup repair job succeeds.
