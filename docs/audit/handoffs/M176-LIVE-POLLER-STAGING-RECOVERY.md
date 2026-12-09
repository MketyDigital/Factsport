# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. The latest self-contained package upload returned HTTP 202, but trigger synchronization still failed and no function was activated. The authenticated smoke and app staging workflow were not reached. The poller is not connected to app staging; production remains untouched.

## Observed staging state

The Cloud Shell screenshots showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

The confirmed app configuration was Node 24, 2048 MB instances, maximum 10 instances, and an empty Always Ready list. GitHub CLI authentication succeeded with repository `ADMIN` permission. The helper set the `FACTSPORT_LIVE_SYNC_TOKEN` repository secret and app settings. The Flex deployment configuration names `DEPLOYMENT_STORAGE_CONNECTION_STRING` as its deployment-storage connection-string setting; the screenshots do not show whether that setting existed.

The initial package smoke returned HTTP 404. After the normalizer packaging fix, the next upload was accepted, but the smoke returned HTTP 503 and `az functionapp function list` returned no names. Deployment receipts showed `RemoteBuild=False`, package upload succeeded, ZIP permission validation failed but deployment continued, FDM fallback completed, and trigger synchronization failed with HTTP 503. No app staging workflow was dispatched and no live room was activated.

## Findings and source changes

1. The helper's initial Flex guard queried top-level `functionAppConfig`, while Azure exposes the property under `properties`. The helper now reads `properties.functionAppConfig`. Microsoft documents this resource shape in the [Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The correction passed exact-head isolated verification in run [48290702555](https://github.com/MketyDigital/Factsport/actions/runs/48290702555).
2. The poller imports the shared normalizer from `lib/live/legacy-espn-summary.mjs`, which the original ZIP omitted. The helper stages the canonical normalizer and rewrites its packaged import. This change passed exact-head isolated verification in run [48293256104](https://github.com/MketyDigital/Factsport/actions/runs/48293256104).
3. The deployment record reports `RemoteBuild=False`, while the helper's ZIP did not contain `node_modules`. The next deployment now installs production dependencies with `npm ci --omit=dev`, includes `node_modules` in the package, omits remote build, and retries the documented trigger-sync ARM operation before the authenticated smoke. Source commit: `195c1f2c05f4e0574f21ea46f4f870cd02ab62de`. The README was updated to match the actual package process.

The latest Cloud Shell screenshot shows `npm ci --omit=dev` succeeded, ZIP deployment received HTTP 202, then the helper retried explicit trigger synchronization and stopped with `Azure Functions trigger synchronization failed after package deployment. No live room was activated.` This run did not reach the authenticated smoke, function-list check, or app staging workflow. The prior receipt also showed `RemoteBuild=False`, trigger-sync HTTP 503, and an empty function list. An HTTP 202 confirms that the deployment endpoint accepted the request; it does not establish that the Functions host started or activated the package.

4. The app's Flex deployment authentication names `DEPLOYMENT_STORAGE_CONNECTION_STRING`, but the helper only explicitly set `AzureWebJobsStorage` plus the poller settings. Microsoft documents that the app setting named by `storageAccountConnectionStringName` must exist for connection-string deployment authentication ([Flex deployment settings](https://learn.microsoft.com/azure/azure-functions/flex-consumption-how-to)). The helper now writes the same storage connection string to both `AzureWebJobsStorage` and `DEPLOYMENT_STORAGE_CONNECTION_STRING`, then checks only the setting names without printing values. This is a targeted configuration correction; whether it resolves host startup still must be confirmed by a clean deployment and trigger sync.

## Next steps

- Pull the latest `refactor/factsport-v2` branch and rerun the guarded helper. It reuses the existing tagged West US group/app and stable sync token, and now sets/checks the Flex deployment-storage setting.
- Confirm trigger sync succeeds and `az functionapp function list` includes `liveRoomActivity`, `pollActiveLiveRoom`, and `recoverStalledLiveRoomPolls`.
- Require the authenticated deactivate smoke to return 204. If sync still fails, use the Azure portal's **Diagnose and solve problems → Flex Consumption Deployment** diagnostics and capture the deployment/host error receipt; stop before app staging.
- After smoke passes, confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
