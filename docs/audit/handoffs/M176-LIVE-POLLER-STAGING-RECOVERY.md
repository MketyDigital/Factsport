# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. The first ZIP deploy was accepted, but its authenticated route smoke returned HTTP 404. No app Worker staging dispatch or production cutover occurred.

## Observed staging state

The Cloud Shell screenshot showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

The confirmed app configuration was Node 24, 2048 MB instances, maximum 10 instances, and an empty Always Ready list. GitHub CLI authentication succeeded with repository `ADMIN` permission. The helper set the `FACTSPORT_LIVE_SYNC_TOKEN` repository secret, updated app settings, and ZIP deployment returned HTTP 202.

The authenticated deactivate smoke then returned HTTP 404 after retries. The helper stopped before dispatching `v2-app-staging.yml`; no live room was activated.

## Findings and source changes

1. The helper's initial Flex guard queried top-level `functionAppConfig`, while Azure exposes the property under `properties`. The helper now reads `properties.functionAppConfig`. Microsoft documents this resource shape in the [Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The correction passed exact-head isolated verification in run [48290702555](https://github.com/MketyDigital/Factsport/actions/runs/48290702555).
2. The poller source imports the shared normalizer from `lib/live/legacy-espn-summary.mjs`, but the first deployment ZIP included only `host.json`, package files, and `src`. This missing runtime module can prevent Azure Functions from registering the HTTP route and is the leading explanation for the 404. The deployment helper now stages the canonical normalizer into the ZIP at `lib/live/legacy-espn-summary.mjs` and rewrites the packaged import to the package-local path. Source commit: `f734630c86f7fc1fd1a68dcb21210a2355cf59d8`.

A 404 can also be produced by the route's deliberate authorization concealment, so confirm function registration and review deployment/host logs if the corrected package still returns 404. Do not expose app setting values while diagnosing.

## Recovery steps

- Pull the latest `refactor/factsport-v2` commit in Cloud Shell.
- Confirm `az functionapp function list` reports `liveRoomActivity`, `pollActiveLiveRoom`, and `recoverStalledLiveRoomPolls` after the corrected deployment.
- Rerun the guarded helper. It reuses the same tagged West US resource group and app settings, deploys the corrected package, and checks the authenticated deactivate path.
- Confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
