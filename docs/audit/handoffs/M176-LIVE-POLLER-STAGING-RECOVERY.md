# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. The latest self-contained package upload returned HTTP 202, but the Functions host reports `Access to the path '/home/site/wwwroot/host.json' is denied. Permission denied.` Trigger synchronization failed, and the authenticated smoke and app staging workflow were not reached. A ZIP permission correction is now committed but has not yet been deployed.

## Observed staging state

The Cloud Shell screenshots showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

The confirmed app configuration was Node 24, 2048 MB instances, maximum 10 instances, and an empty Always Ready list. GitHub CLI authentication succeeded with repository `ADMIN` permission. The helper set the `FACTSPORT_LIVE_SYNC_TOKEN` repository secret and app settings. The Flex deployment configuration names `DEPLOYMENT_STORAGE_CONNECTION_STRING`; the corrected helper now sets and checks both that setting and `AzureWebJobsStorage` without printing values.

The initial package smoke returned HTTP 404. After the normalizer packaging fix, the next upload was accepted, but the smoke returned HTTP 503 and `az functionapp function list` returned no names. Deployment receipts showed `RemoteBuild=False`, package upload succeeded, ZIP permission validation failed but deployment continued, FDM fallback completed, and trigger synchronization failed with HTTP 503. No app staging workflow was dispatched and no live room was activated.

## Findings and source changes

1. The helper's initial Flex guard queried top-level `functionAppConfig`, while Azure exposes the property under `properties`. The helper now reads `properties.functionAppConfig`. Microsoft documents this resource shape in the [Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The correction passed exact-head isolated verification in run [48290702555](https://github.com/MketyDigital/Factsport/actions/runs/48290702555).
2. The poller imports the shared normalizer from `lib/live/legacy-espn-summary.mjs`, which the original ZIP omitted. The helper stages the canonical normalizer and rewrites its packaged import. This change passed exact-head isolated verification in run [48293256104](https://github.com/MketyDigital/Factsport/actions/runs/48293256104).
3. The deployment record reports `RemoteBuild=False`, while the helper's ZIP did not contain `node_modules`. The next deployment now installs production dependencies with `npm ci --omit=dev`, includes `node_modules` in the package, omits remote build, and retries the documented trigger-sync ARM operation before the authenticated smoke. Source commit: `195c1f2c05f4e0574f21ea46f4f870cd02ab62de`. The README was updated to match the actual package process.

The latest Cloud Shell screenshot shows `npm ci --omit=dev` succeeded, ZIP deployment received HTTP 202, then explicit trigger synchronization failed before the authenticated smoke or app staging workflow. The portal shows the app resource as Running but raises a Functions runtime error: `System.Private.CoreLib: Access to the path '/home/site/wwwroot/host.json' is denied. Permission denied.` The app-settings guard had passed, so the deployment-storage connection-string setting was present by name. An HTTP 202 only confirms that Azure accepted the upload; it does not establish that the host started or activated the package.

4. The app's Flex deployment authentication names `DEPLOYMENT_STORAGE_CONNECTION_STRING`. The helper now writes the same connection string to that setting and `AzureWebJobsStorage`, and its name-only guard passed on the latest run. This correction did not resolve the host startup error.
5. The portal error identifies a package file permission problem. The helper starts with `umask 077` to protect credentials; that also makes newly copied package files private unless normalized. Earlier deployment output said ZIP permission validation failed but continued. Before creating the ZIP, the helper now runs `chmod -R a+rX` on the code tree, sets `host.json` to `0644`, and verifies that mode. Flex runs the app from its package, mounted as a read-only `wwwroot` ([package deployment guidance](https://learn.microsoft.com/azure/azure-functions/deployment-zip-push)). This is the correction to verify next.

## Next steps

- Pull the latest `refactor/factsport-v2` branch and rerun the guarded helper. It reuses the existing tagged West US group/app and stable sync token, and now normalizes package permissions before ZIP creation.
- Check that Azure no longer reports ZIP permission validation failure; confirm trigger sync succeeds and `az functionapp function list` includes `liveRoomActivity`, `pollActiveLiveRoom`, and `recoverStalledLiveRoomPolls`.
- Require the authenticated deactivate smoke to return 204. If host startup or sync still fails, capture the Flex Consumption Deployment diagnostic and runtime log entry, then stop before app staging.
- After smoke passes, confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
