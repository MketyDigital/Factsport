# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. The latest package was uploaded, but trigger synchronization returned HTTP 503 and the function list remained empty. The poller is not connected to app staging; production remains untouched.

## Observed staging state

The Cloud Shell screenshots showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

The confirmed app configuration was Node 24, 2048 MB instances, maximum 10 instances, and an empty Always Ready list. GitHub CLI authentication succeeded with repository `ADMIN` permission. The helper set the `FACTSPORT_LIVE_SYNC_TOKEN` repository secret and app settings.

The initial package smoke returned HTTP 404. After the normalizer packaging fix, the next upload was accepted, but the smoke returned HTTP 503 and `az functionapp function list` returned no names. Deployment receipts showed `RemoteBuild=False`, package upload succeeded, ZIP permission validation failed but deployment continued, FDM fallback completed, and trigger synchronization failed with HTTP 503. No app staging workflow was dispatched and no live room was activated.

## Findings and source changes

1. The helper's initial Flex guard queried top-level `functionAppConfig`, while Azure exposes the property under `properties`. The helper now reads `properties.functionAppConfig`. Microsoft documents this resource shape in the [Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The correction passed exact-head isolated verification in run [48290702555](https://github.com/MketyDigital/Factsport/actions/runs/48290702555).
2. The poller imports the shared normalizer from `lib/live/legacy-espn-summary.mjs`, which the original ZIP omitted. The helper stages the canonical normalizer and rewrites its packaged import. This change passed exact-head isolated verification in run [48293256104](https://github.com/MketyDigital/Factsport/actions/runs/48293256104).
3. The deployment record reports `RemoteBuild=False`, while the helper's ZIP did not contain `node_modules`. The next deployment now installs production dependencies with `npm ci --omit=dev`, includes `node_modules` in the package, omits remote build, and retries the documented trigger-sync ARM operation before the authenticated smoke. Source commit: `195c1f2c05f4e0574f21ea46f4f870cd02ab62de`. The README was updated to match the actual package process.

The latest 503 and empty function list do not establish whether the handler reached the Storage path. The self-contained package and explicit sync must pass before drawing that conclusion.

## Next steps

- Pull the latest `refactor/factsport-v2` branch and rerun the guarded helper. It reuses the existing tagged West US group/app and the stable sync token.
- Confirm the deployment logs show the package uploaded and trigger sync succeeds; confirm `az functionapp function list` includes `liveRoomActivity`, `pollActiveLiveRoom`, and `recoverStalledLiveRoomPolls`.
- Require the authenticated deactivate smoke to return 204. If trigger sync or smoke fails again, capture the deployment/host error receipts and stop before dispatching app staging.
- After smoke passes, confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
