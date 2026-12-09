# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: The dedicated West US Flex app and storage exist. The corrected ZIP deployment was accepted, but the authenticated route smoke returned HTTP 503 and Azure's function list was empty immediately afterward. No app Worker staging dispatch or production cutover occurred.

## Observed staging state

The Cloud Shell screenshot showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

The confirmed app configuration was Node 24, 2048 MB instances, maximum 10 instances, and an empty Always Ready list. GitHub CLI authentication succeeded with repository `ADMIN` permission. The helper set the `FACTSPORT_LIVE_SYNC_TOKEN` repository secret, updated app settings, and ZIP deployment returned HTTP 202.

The initial package's authenticated deactivate smoke returned HTTP 404. After the packaging correction below was pulled, the second ZIP deployment was accepted, but the smoke returned HTTP 503. Immediately afterward, `az functionapp function list` returned no function names. The helper stopped before dispatching `v2-app-staging.yml`; no live room was activated.

## Findings and source changes

1. The helper's initial Flex guard queried top-level `functionAppConfig`, while Azure exposes the property under `properties`. The helper now reads `properties.functionAppConfig`. Microsoft documents this resource shape in the [Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The correction passed exact-head isolated verification in run [48290702555](https://github.com/MketyDigital/Factsport/actions/runs/48290702555).
2. The poller source imports the shared normalizer from `lib/live/legacy-espn-summary.mjs`, but the first deployment ZIP included only `host.json`, package files, and `src`. This missing runtime module could prevent Azure Functions from registering the HTTP route. The deployment helper now stages the canonical normalizer into the ZIP at `lib/live/legacy-espn-summary.mjs` and rewrites the packaged import to the package-local path. Source commit `f734630c86f7fc1fd1a68dcb21210a2355cf59d8` passed exact-head isolated verification in run [48293256104](https://github.com/MketyDigital/Factsport/actions/runs/48293256104).
3. The corrected package has not yet passed its smoke. An HTTP 503 can come from the handler's storage-registry error path, while an empty management-plane function list can indicate trigger indexing or deployment startup is incomplete. Inspect deployment status/logs and the function list after deployment settles; do not assume either explanation without receipts.

## Next steps

- Inspect `az functionapp log deployment list/show` for the latest ZIP deployment and check current function names with `az functionapp function list`. Do not expose app setting values or tokens.
- Confirm the names `liveRoomActivity`, `pollActiveLiveRoom`, and `recoverStalledLiveRoomPolls` are indexed. If the platform is still processing deployment, wait for completion before retrying the smoke.
- If indexed, run an authenticated deactivate probe and capture only the HTTP status and response body. A handler-level 503 means investigate Storage connection/permissions and Table creation; an empty function list means inspect deployment/build/host startup logs and trigger sync.
- Do not rerun the helper until the deployment state is clear. Its earlier run already set the GitHub Actions secret and app settings; the corrected package can be redeployed once the platform is healthy.
- After smoke returns 204, confirm the app staging workflow dispatch succeeds with Azure primary disabled.
- Then verify a real active linked fixture, poll freshness, end-to-end delay, disconnect cleanup, 90-second Cloudflare fallback, and Azure recovery before considering a separate staging dispatch to enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed. Media remains blocked on staging verification and the remaining release gates in M175.
