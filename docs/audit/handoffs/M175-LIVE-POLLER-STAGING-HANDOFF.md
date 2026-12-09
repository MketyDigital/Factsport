# M175 — Live-poller staging handoff and Media release status

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: source handoff prepared; consolidated staging helper is gated until Media source review is complete. No Azure resource, staging Worker, scheduler, production route, or DNS change was made by this milestone.

## Finding

The app staging workflow previously generated a different `FACTSPORT_LIVE_SYNC_TOKEN` for every deployment. The Azure Function needs that same token, and the app build had no workflow input for the Azure poll-room URL or primary flag. As a result, the Azure poller could not be securely connected through the normal staging workflow.

## Changes

- The manual app staging workflow now accepts the staging poll-room URL and an Azure-primary boolean, defaulting to false. It validates the exact HTTPS route and a Factsport staging Azure host before any deployment.
- If a poller URL is supplied, the workflow requires the stable `FACTSPORT_LIVE_SYNC_TOKEN` GitHub secret, passes the same value to the Worker secret store, and binds the URL/primary value into the Worker build. With no poller configured, the existing protected app-staging path still receives an ephemeral live-sync secret.
- Added `infra/azure/functions/live-poller/deploy-staging-cloudshell.sh` for the consolidated staging window. It targets a dedicated staging resource group, a Standard_LRS StorageV2 account, and a Node 24 Flex Consumption Function App with Always Ready at zero and a 10-instance staging cap. It protects the shared token, deploys the source package, and performs an authenticated `deactivate` smoke against a new random match ID to check the route and Table Storage.
- The helper checks that it is running from a clean checkout of the repository branch and refuses to run unless `FACTSPORT_MEDIA_CONSOLIDATED_STAGING=1`. It dispatches the app staging workflow with Azure primary disabled. Enabling Azure primary remains a separate action after live-path and fallback evidence.
- Corrected the Flex Consumption setup notes: do not set `FUNCTIONS_EXTENSION_VERSION`, `FUNCTIONS_WORKER_RUNTIME`, or `WEBSITE_RUN_FROM_PACKAGE`; Node 24 and Functions v4 belong in the Function App resource configuration, and deployment uses the supported ZIP package flow.
- Added `infra/azure/inspect-media-sports-staging-receipts.sh`, a read-only Cloud Shell utility that checks the active Logic App definition for the Football-data final action and prints only the latest run/action status, timing and code fields. It does not retrieve secure action inputs or outputs.

## Verification and boundaries

- `bash -n infra/azure/functions/live-poller/deploy-staging-cloudshell.sh` passed locally after the final helper edit.
- The poller workflow/helper and read-only Logic App receipt inspector passed exact-head isolated verification on commit `49b8a6d526fe9a125f2f261b3aee56af9e64bc79` in run [48267687056](https://github.com/MketyDigital/Factsport/actions/runs/48267687056). The current source/documentation head `3f7c6b62339d6dee6512de37e9ace057e22be508` passed run [48267810596](https://github.com/MketyDigital/Factsport/actions/runs/48267810596). The existing engine regression suite, TypeScript static check, consent/schema contract checks, migration inventory and critical Media contract checks all passed. Earlier exact-head runs also passed for the workflow wiring (run [48265095290](https://github.com/MketyDigital/Factsport/actions/runs/48265095290)), runtime notes (run [48265418022](https://github.com/MketyDigital/Factsport/actions/runs/48265418022)), initial helper (run [48265441375](https://github.com/MketyDigital/Factsport/actions/runs/48265441375)), and typed-input helper (run [48265978543](https://github.com/MketyDigital/Factsport/actions/runs/48265978543)).
- The helper was not executed because Azure CLI/resource access is unavailable in this workspace. No Azure secret was created, no Function App was deployed, and no app staging workflow was dispatched.
- The last actual app staging evidence remains M174, run [48075047741](https://github.com/MketyDigital/Factsport/actions/runs/48075047741), deployed at `https://factsport-v2-staging.dry-glitter-7e16.workers.dev`. Its audit passed protected route and browser checks but its data snapshot reported 354 matches, 6 competitions, 1 provider, 0 live matches, 21 finished matches, 345 match rows older than 24 hours, and 217 overdue scheduled matches without ESPN links. This handoff does not change or resolve those data findings.

## Remaining Media gates

1. Finish all remaining Media source and legacy-parity review before the consolidated staging window. M138 and M139 supersede earlier scheduler notes: keep the existing sports Logic App as the single scheduler, deploy the current canonical definition into that same app, and do not rerun the initial setup script or create a second Logic App.
2. During the consolidated staging run, verify protected action receipts and aggregate writer summaries for ESPN sync, Football-data final verification, schedule refresh, ESPN cup imports and competition snapshots. Do not expose secure action inputs or outputs.
3. Refresh representative linked/unlinked fixtures and prove provider coverage, fresh records, live/halftime/finished transitions, delayed Football-data fallback boundaries, two-observation final confirmation, disagreement review receipts, and no score/status regression.
4. Deploy and verify the live Azure poller against a real active linked fixture. Measure end-to-end update delay, poll count, disconnect cleanup, 90-second DO fallback and recovery to Azure; then check Azure and Cloudflare usage.
5. Complete the page-by-page responsive, keyboard/screen-reader, performance and crawler review; verify real Entra sign-in plus distinct author/reviewer/publisher roles; complete rights/public-content, AdSense/legal/consent owner review; and perform V2 PITR restore and route/rollback rehearsal.
6. Keep AI generation as protected draft-only work. Test admin credential save/use with an owner-provided provider key and stable master key; verify cost limits, idempotency, source receipts and human review. The master-key format remains unrestricted for non-empty text as established in M173.

**Release decision:** Media is not ready for production cutover. Staging remains gated until source work is complete, and production remains paused.
