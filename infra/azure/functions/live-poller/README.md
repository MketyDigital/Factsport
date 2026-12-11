# Factsport live ESPN poller

Status (updated 2026-12-10): the West US Flex poller package deployed, trigger sync passed, the three functions registered, and the authenticated deactivate/Table smoke passed. The exact-head protected app staging run 48489269038 then passed, but it had zero live matches to exercise Azure room activation, ingest, fallback or recovery. The workflow keeps Azure live-primary disabled by default. Logic App operation is reported by the owner; action-level receipts still need verification. Media production release remains blocked on provider freshness/linkage and the other gates below.

## Data path

- The Cloudflare match room activates one Azure Table lease when the first viewer connects and removes it when the last viewer leaves.
- The HTTP activation endpoint starts one Storage Queue chain for that match. Each message performs one ESPN summary read, sends a summary to the protected Cloudflare ingest route only when its stable signature changes or the 60-second baseline is due, then schedules the next poll about three seconds after the previous poll began.
- Poll tokens and Azure Table ETags ensure that a duplicate queue message cannot create a second polling chain. A one-minute timer recovers a queue chain that stopped after a host/storage failure, before the 90-second DO fallback is normally needed.
- Each room lease expires unless Azure receives a successful Cloudflare ingest within two minutes. That bounds abandoned/provider-failure polling; a healthy 60-second baseline renews the lease, and a disconnected DO returns `410` so Azure removes the room immediately.
- If a new room has no first Azure snapshot after five seconds, or Azure later delivers nothing for 90 seconds, the Durable Object starts its direct three-second ESPN fallback. When Azure resumes, the room returns to the Azure path.
- Football-data final-result verification remains in the existing Logic App/database writer. Neither this Function app nor the live DO may change match scores in PostgreSQL.

## Runtime and storage

Use Azure Functions runtime v4 with Node.js 24 on **Flex Consumption**. Initial provisioning remains on-demand. Existing staging capacity may be configured separately with the guarded Always Ready helper below. The guarded helper caps staging scale-out at 10 instances. The app uses one StorageV2 `Standard_LRS` account for Azure Table Storage (`FactsportLiveRooms`) and Storage Queue (`factsport-live-room-polls`); do not add a database or broker for these ephemeral active-room leases.

The staging helper retains Application Insights for fault and latency evidence. Function execution, Storage transactions, telemetry and network are billed separately; monitor the Azure startup-credit subscription in Cost Management after the staging run. A live fixture polls about 2,400 times during a two-hour match. The one-minute recovery timer is about 43,200 executions in a 30-day month. These figures are workload estimates, not a bill quote. See [Azure Functions pricing](https://azure.microsoft.com/pricing/details/functions/), [Flex Consumption setup](https://learn.microsoft.com/azure/azure-functions/flex-consumption-how-to) and [supported runtime versions](https://learn.microsoft.com/azure/azure-functions/functions-versions).

## Required Function App settings

- `AzureWebJobsStorage=<StorageV2 connection string>`
- `DEPLOYMENT_STORAGE_CONNECTION_STRING=<same StorageV2 connection string>`
- `FACTSPORT_LIVE_SYNC_TOKEN=<stable 32+ character shared secret>`
- `FACTSPORT_LIVE_INGEST_URL=https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/live-ingest`

Node.js 24 and Functions runtime v4 are selected in the Flex Function App resource configuration. This app's `functionAppConfig.deployment.storage.authentication.storageAccountConnectionStringName` points to `DEPLOYMENT_STORAGE_CONNECTION_STRING`, so the helper writes the same StorageV2 connection string to that setting and `AzureWebJobsStorage`; it verifies the setting names without printing their values. Microsoft requires the named deployment-storage app setting to exist when using connection-string authentication. Do not add `FUNCTIONS_EXTENSION_VERSION` or `FUNCTIONS_WORKER_RUNTIME` app settings: Flex manages the Functions runtime and defines the language/runtime version in `functionAppConfig.runtime`. Do not add `WEBSITE_RUN_FROM_PACKAGE`; Flex package deployment manages deployment storage. The deployment receipt reported `RemoteBuild=false`, so the helper now creates a ready-to-run package in Cloud Shell: it installs production dependencies with `npm ci --omit=dev`, includes `node_modules` and the shared ESPN normalizer, and deploys the complete ZIP without relying on remote build. Because the helper uses `umask 077` to protect credentials, it explicitly normalizes the package tree with `chmod -R a+rX`, sets root `host.json` to mode `0644`, and checks that mode before ZIP creation; this ensures the Functions host can read the mounted package. After deployment it calls the documented `syncfunctiontriggers` ARM operation, then verifies the authenticated route and Table Storage. See Microsoft's [Flex Consumption app settings guidance](https://learn.microsoft.com/azure/azure-functions/functions-app-settings), [Flex package requirements](https://learn.microsoft.com/azure/azure-functions/flex-consumption-how-to) and [trigger synchronization guidance](https://learn.microsoft.com/azure/azure-functions/functions-deployment-technologies).

The same `FACTSPORT_LIVE_SYNC_TOKEN` must be stored in Azure Function App settings and the `MketyDigital/Factsport` GitHub Actions repository secret. The staging workflow passes it to the Cloudflare Worker secret store. It must remain stable across app deploys so Azure and the Worker continue to authenticate one another. Keep the connection string and token out of source, logs, and command history.

## Guarded staging handoff

Run the helper only in the single consolidated Media staging window, after source implementation and review are complete. It refuses to run without the explicit staging-window variable. Choose a region listed by `az functionapp list-flexconsumption-locations`, then use a clean checkout of `refactor/factsport-v2`:

```bash
FACTSPORT_MEDIA_CONSOLIDATED_STAGING=1 AZURE_LOCATION=<supported-region> bash infra/azure/functions/live-poller/deploy-staging-cloudshell.sh
```

The helper is staging-scoped. It uses a dedicated `rg-factsport-v2-live-staging` group, a subscription-derived storage/app name, tags and checks the resource identity/configuration before reuse. It creates/reuses one Standard_LRS account and one Node 24 Flex Function App (zero warm instances on initial creation, reviewed warm groups preserved on reuse) and a 10-instance on-demand staging cap. It stores the shared token in Azure and GitHub without printing it, builds a complete ready-to-run package, deploys it, manually syncs triggers, and confirms all three expected Functions are registered. It then sends an authenticated `deactivate` request from a private body file using only a new random match ID and lease ID; that checks the route and Table Storage without activating a room or fetching ESPN. On failure, it prints only the sanitized JSON error/reason. Finally it dispatches the protected app staging workflow with the poller URL and **Azure primary disabled**. `gh workflow run --json` input values must be strings, including the boolean-valued workflow input; the helper encodes it as `"false"`.

The app workflow inputs are also available for a later manual dispatch:

- `live_poller_url`: exact HTTPS route `https://factsportv2stg*.azurewebsites.net/api/media/live-room`. A stable repository secret is required when this is set.
- `enable_azure_live_primary`: defaults to `false`; it can be enabled only after live-room staging checks pass. For the GitHub CLI JSON dispatch payload, serialize the value as the string `"false"`.

The current M174 staging inventory (2026-12-08) reported zero live matches, 217 overdue scheduled fixtures without ESPN links, 345 match rows older than 24 hours, and one provider record. Therefore the authenticated Function/Storage smoke is not evidence of live ESPN polling, ingest latency, provider parity, or score correctness. Refresh and verify representative linked fixtures first. Then observe live/halftime/finished updates, confirm the 90-second Cloudflare fallback during poller failure, and confirm Azure recovery before a separate staging dispatch enables Azure primary.

The existing staging Logic App is already enabled and owns the scheduler after Cloudflare schedule triggers were retired. During the consolidated staging window, run `bash infra/azure/inspect-media-sports-staging-receipts.sh` from the clean repository checkout. It checks whether the active definition includes the Football-data result action, then lists only run/action status, timing and code fields for the latest ten runs. It never fetches or prints secure action inputs/outputs. The script uses Microsoft's [workflow-runs](https://learn.microsoft.com/rest/api/logic/workflow-runs/list?view=rest-logic-2019-05-01) and [workflow-run-actions](https://learn.microsoft.com/rest/api/logic/workflow-run-actions/list?view=rest-logic-2019-05-01) read endpoints. Inspect protected action receipts and per-writer summaries before relying on the scheduler; do not rerun the initial scheduler handoff script or add a second scheduler. The Azure live poller is an independent match-room path and never writes PostgreSQL scores.

No production app route, domain, DNS, scheduler, database or provider credential is changed by this source handoff.


## Current Media staging evidence — 2026-12-10

The protected app/browser staging run on exact head 5fdc72c6e24ab4b6a040f79f103eeb0432e0e2c7 passed along with isolated verification and the native build. Its read-only database probe reported zero live matches and 227 overdue scheduled rows with no ESPN linkage, so no active live-room test was possible. Keep FACTSPORT_LIVE_AZURE_PRIMARY=false until a current linked fixture completes the activation, ingest, 90-second Cloudflare fallback and Azure recovery checks. The checked-in app workflow defaults this setting to false.

The staging owner reports that the separate sports Logic App is running. Its active definition/run/action receipts are not verified by the app staging workflow. Use bash infra/azure/inspect-media-sports-staging-receipts.sh from the authenticated Cloud Shell to inspect only workflow state, action status/timing and HTTP/provider codes. The script does not read or print secure action inputs, outputs or errors. Compare the active definition to the checked-in serial, retry-disabled, secure-I/O template and the Free-tier call budget before declaring schedule/final-result coverage healthy.

## Owner-approved Always Ready staging capacity (2026-12-11)

The dedicated existing app factsportv2stg693b87c2 may use one warm HTTP group instance (liveRoomActivity) and one warm queue function instance (pollActiveLiveRoom), default 4096 MB each. The recovery timer remains on demand. The separate configuration helper does not deploy code, create resources, change tokens or enable Azure primary. Inspect first, then explicitly approve apply:

```bash
bash infra/azure/functions/live-poller/configure-always-ready-staging.sh inspect
FACTSPORT_CONFIRM_ALWAYS_READY=APPLY-STAGING-WARM-CAPACITY bash infra/azure/functions/live-poller/configure-always-ready-staging.sh apply
```

Override FACTSPORT_LIVE_HTTP_ALWAYS_READY, FACTSPORT_LIVE_POLL_ALWAYS_READY (0–2) and FACTSPORT_LIVE_INSTANCE_MEMORY_MB (512, 2048, 4096). Set both counts to 0 and memory to 2048 to restore the prior on-demand profile. The memory selection applies to all instances, not only warm ones. Two 4 GB warm instances incur continuous baseline charges even when idle; execution and storage/telemetry billed separately. Check region quota, zone redundancy and costs. Warm capacity reduces startup latency but does not guarantee zero cold starts under scale-out or restarts. Keep Azure primary false until real linked fixture activation, queue, ingest, fallback and recovery tests pass. See https://learn.microsoft.com/azure/azure-functions/flex-consumption-how-to and https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan.
