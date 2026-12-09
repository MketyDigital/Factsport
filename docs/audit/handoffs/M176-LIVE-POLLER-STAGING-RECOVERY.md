# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. After the package-permission correction, the latest run passed trigger synchronization but the authenticated deactivate/Table smoke returned HTTP 400. The app staging workflow did not run and the poller is not connected.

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

The earlier portal screenshot showed a Functions runtime error: `System.Private.CoreLib: Access to the path '/home/site/wwwroot/host.json' is denied. Permission denied.` After the ZIP permission correction, the latest Cloud Shell run installed 33 runtime packages, received HTTP 202 from ZIP deployment, and passed explicit trigger synchronization. The authenticated deactivate/Table smoke then returned HTTP 400, so the app staging workflow was not dispatched. The previous helper discarded the response body; the exact 400 reason was not captured.

4. The app's Flex deployment authentication names `DEPLOYMENT_STORAGE_CONNECTION_STRING`. The helper now writes the same connection string to that setting and `AzureWebJobsStorage`, and its name-only guard passed on the latest run. This correction did not resolve the host startup error.
5. The portal error identified a package file permission problem. The helper now runs `chmod -R a+rX` on the code tree, sets `host.json` to `0644`, and verifies that mode before ZIP creation. The latest run passing trigger sync is consistent with the host now being able to load the package, though deployment validation details should still be monitored. Flex runs the app from its package, mounted as read-only `wwwroot` ([package deployment guidance](https://learn.microsoft.com/azure/azure-functions/deployment-zip-push)).
6. The HTTP 400 came from the safe deactivate probe, before it could activate a room or fetch ESPN. Deactivation uses only `matchId` and `leaseId`; it does not need ESPN linkage, but the previous handler validated `espnId` for both actions. The handler now validates ESPN IDs only on `activate`, and returns sanitized reason codes for invalid action/match/lease/ESPN fields. The helper now sends the smoke JSON from a private file using `curl --data-binary`, checks that all three expected functions are registered after trigger sync, and reports only the sanitized error/reason if the probe fails. The route/helper changes passed the repository's isolated verification runs [#1805](https://github.com/MketyDigital/Factsport/actions/runs/48342741786), [#1806](https://github.com/MketyDigital/Factsport/actions/runs/48342745958), [#1807](https://github.com/MketyDigital/Factsport/actions/runs/48342853062), [#1808](https://github.com/MketyDigital/Factsport/actions/runs/48342991268), and [#1809](https://github.com/MketyDigital/Factsport/actions/runs/48343082957). A local mock HTTP probe confirmed the private body-file request decodes to the expected JSON and UUIDs and receives 204; that does not replace the Azure auth/Functions/Table smoke. The revised route and helper remove the request-encoding ambiguity and make any remaining 400 diagnosable.

## Next steps

- Pull the latest `refactor/factsport-v2` branch and rerun the guarded helper. It reuses the existing tagged West US group/app and stable sync token, normalizes ZIP permissions, verifies the three registered Functions, and sends the simplified deactivate probe.
- Require the authenticated Table smoke to return 204. If it fails, the helper now prints only the sanitized response error/reason; capture that plus the Flex Consumption Deployment diagnostic and stop before app staging.
- After smoke passes, confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
