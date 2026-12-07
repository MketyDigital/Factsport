# Factsport live ESPN poller

This Node.js Azure Functions v4 app is the active-match ESPN poller. It is source-only until the owner-approved consolidated Media staging window; do not deploy this app or enable the Cloudflare Azure-primary flag before that gate.

## Data path

- The Cloudflare match room activates one Azure Table lease when the first viewer connects and removes it when the last viewer leaves.
- The HTTP activation endpoint starts one Storage Queue chain for that match. Each message performs one ESPN summary read, sends a summary to the protected Cloudflare ingest route only when its stable signature changes or the 60-second baseline is due, then schedules the next poll about three seconds after the previous poll began.
- Poll tokens and Azure Table ETags ensure that a duplicate queue message cannot create a second polling chain. A one-minute timer recovers a queue chain that stopped after a host/storage failure, before the 90-second DO fallback is normally needed.
- Each room lease expires unless Azure receives a successful Cloudflare ingest within two minutes. That bounds abandoned/provider-failure polling; a healthy 60-second baseline renews the lease, and a disconnected DO returns `410` so Azure removes the room immediately.
- Azure never writes match rows. Cloudflare's Durable Object fans updates out over its existing hibernatable WebSockets. If a new room has no first Azure snapshot after five seconds, or Azure later delivers nothing for 90 seconds, the DO starts its direct three-second ESPN fallback; when Azure resumes, the room returns to the Azure path.
- Football-data final-result verification remains in the existing Logic App/database writer. Neither this Function app nor the live DO may change scores in PostgreSQL.

## Runtime and storage

Use Azure Functions runtime v4 with Node.js 24 on **Flex Consumption, On-Demand only**. Leave Always Ready at zero; do not use Premium or App Service for this poller. Linux Consumption does not support Node.js 24, so Flex Consumption is the low-idle-cost Linux option that matches the locked runtime. The app uses one StorageV2 account for both Azure Table Storage (`FactsportLiveRooms`) and Storage Queue (`factsport-live-room-polls`); do not create a separate paid database or message broker for these ephemeral active-room leases.

Cost model: one active fixture produces about 2,400 queue-trigger executions during a two-hour match. Flex Consumption's monthly execution/GB-second grants are shared across the subscription; Storage transactions, logs and network are billed separately. The one-minute recovery timer is about 43,200 executions per 30-day month. Use the on-demand meters only and inspect Azure Cost Management after the consolidated staging run. Current plan and language details: [Azure Functions pricing](https://azure.microsoft.com/pricing/details/functions/) and [supported runtime versions](https://learn.microsoft.com/azure/azure-functions/functions-versions).

Required Function App settings:

- `FUNCTIONS_EXTENSION_VERSION=~4`
- `FUNCTIONS_WORKER_RUNTIME=node`
- `AzureWebJobsStorage=<StorageV2 connection string>`
- `FACTSPORT_LIVE_SYNC_TOKEN=<same random 32+ byte secret as the Cloudflare Worker>`
- `FACTSPORT_LIVE_INGEST_URL=https://<staging-host>/api/internal/live-ingest`

Optional settings are `FACTSPORT_LIVE_ROOMS_TABLE` and `FACTSPORT_LIVE_POLL_QUEUE`; defaults are shown above. Keep the storage connection string and shared token in the Azure Function App's protected settings and the Cloudflare Worker secret store. Never commit them or place them in shell history/output.

The queue listener's one-second maximum idle poll interval favors low-latency three-second updates. Azure documents that queue polling backs off while idle and that the polling wait itself is not billed as Function execution time; Storage transaction charges still apply. The one-minute recovery timer uses about 43,200 executions per 30-day month even with no active rooms. Azure startup credit can cover these small runtime/storage charges; confirm actual costs in Cost Management after staging.

## Consolidated staging sequence

After all Media source work and review are complete:

1. Deploy the Function app and set its protected app settings.
2. Set the Cloudflare Function URL and the identical shared token; keep `FACTSPORT_LIVE_AZURE_PRIMARY=false` initially.
3. Run the authenticated activation, active-room poll, ingest, queue recovery and stale-fallback checks on staging.
4. Enable Azure primary only after those checks pass; verify the DO sends no healthy-path three-second alarms and that ESPN changes arrive with the expected delay.
5. Fault-inject Function/queue outages, confirm the DO falls back after 90 seconds and returns to Azure after recovery, then measure real Azure and Cloudflare usage before the single Media cutover.

No staging or production resources have been changed by this source implementation.
