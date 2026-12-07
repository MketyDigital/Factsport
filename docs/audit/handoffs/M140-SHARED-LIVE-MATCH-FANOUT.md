# M140 — Shared Cloudflare Live-Match Fan-out

Date: 2026-12-07  
Repository: MketyDigital/Factsport  
Branch: `refactor/factsport-v2`  
Status: local Azure Function/Cloudflare implementation verified in source; no staging deployment, production change, or cutover.

## Goal

Keep ESPN as the fast frontend source for correctly linked live matches while avoiding a repeating request from every browser. The separate Logic App and PostgreSQL ingestion continue to own background schedule/result synchronization. The live viewer path is read-only and does not write match scores to PostgreSQL.

## Runtime path

- A same-origin stream route validates the WebSocket upgrade, origin, canonical UUID, linked ESPN ID, and live database status.
- A short-lived Cloudflare Cache API entry and isolate-local in-flight lookup coalesce the canonical row check during connection bursts.
- A Node.js Azure Function app stores active room leases in Azure Table Storage. A Storage Queue starts one self-renewing approximately three-second ESPN poll chain for each active fixture, so provider polling functions run only while viewers have active match rooms. The queue trigger backs off while idle; a one-minute recovery timer scans for stalled chains and re-enqueues them.
- The Azure Function compares a signature of the exact legacy-normalized public live frame and sends only meaningful changes plus a 60-second health/clock baseline to the existing Cloudflare Durable Object. Predictor or provider-metadata changes that do not alter the public frame do not trigger a DO request. ESPN clock-only movement is interpolated by browsers and does not cause a request every three seconds.
- Each Azure room lease expires after two minutes without a successful DO ingest; a healthy baseline renews it, disconnects return `410` and remove the queue chain, and the minute recovery scan also cleans up expired leases.
- A SQLite Durable Object is named by canonical match ID. Hibernatable WebSockets remain the browser fan-out. The room does not poll ESPN on the healthy Azure path; a 90-second liveness watchdog switches it to the existing direct ESPN poll every three seconds if Azure stops delivering. A five-second first-snapshot grace also starts fallback on a new room if Azure has not delivered its initial snapshot. When Azure resumes, the room returns to the low-request path. The DO cancels its alarm when the room empties and stops polling on a terminal ESPN status.
- All watchers of one fixture share the same Azure provider request chain and DO room. Multiple fixtures use independent leases and poll chains; viewer count does not multiply ESPN polls or health messages.
- Each browser tab uses one WebSocket per match. If a page needs both scoreboard and detail data, it upgrades that one connection to the richer stream while the detail subscriber remains active.
- Score-only frames contain status, score, clock, penalties, half-time values and aggregate. Full detail frames carry the legacy-normalized statistics, lineups, events, venue and referees. ESPN clock-only changes do not trigger a frame every three seconds; the healthy Azure path sends a 60-second clock baseline, the direct fallback sends one at most every 30 seconds, and all meaningful match changes are sent.
- A failed socket reconnects with bounded exponential backoff. It does not launch a per-browser REST poll against ESPN. Scheduled checks use one batched PostgreSQL snapshot per page (60 seconds near kickoff); final-score reconciliation checks use the same DB-only snapshot every five minutes for up to three checks, unless the verified Football-data correction arrives sooner. An 8-second in-tab cache coalesces simultaneous widget refreshes, and the production endpoint adds a 10-second Cloudflare edge cache. Hidden tabs close streams and pause slow checks.
- Fixture lists use that batched PostgreSQL snapshot to detect a scheduled-to-live transition; once the row is live, the browser switches to its shared WebSocket room. This status check never polls ESPN and does not run every three seconds. A final score that Football-data later verifies is picked up from the canonical snapshot; the live Worker remains read-only.
- ESPN provider errors use bounded backoff. Client-supplied ESPN IDs are never authority; route verification binds them to the canonical database row.

## Request scale

At a three-second interval, one continuously watched match makes about 1,200 ESPN reads per hour, or 2,400 in a two-hour match. Those reads execute in the Azure Function app, not in the DO. Ten thousand watchers of that same fixture do not multiply provider reads to 24 million. They do create 10,000 client WebSocket connections/handshakes, and the room handles meaningful change fan-out. A browser watching more than one live match has one connection per match; provider request count is one per unique active fixture, not one global request for all different matches.

For example, if the same 10,000 viewers all watch the same three live fixtures for two hours, the rooms make 7,200 ESPN summary reads in total (2,400 per fixture); they do not make 72 million reads. The viewers still require 30,000 match WebSocket connections in aggregate, and each fixture room handles its own fan-out.

The healthy path adds approximately one DO ingest request per active room per minute for its liveness/clock baseline, plus one request for each meaningful ESPN change. That is about 120 baseline ingest requests per two-hour match before change events, independent of audience size. The live feed can still incur DO requests and execution when clients connect, Azure updates arrive, fallback alarms run, or WebSockets fan out; this is not zero-cost. Azure queue/table operations and Function executions are also billable after their subscription allowances, with the user's startup credit available for Azure charges. No cost is asserted until actual account pricing and observed usage are checked.

The 90-second watchdog is a deliberate cost/availability tradeoff: a missed ESPN change still appears in about three seconds on a healthy feed, while DO direct polling begins only after Azure has failed to deliver for 90 seconds. Once fallback begins, the direct Cloudflare room continues at three seconds until Azure recovers. Monitor the failover interval during the consolidated staging load and fault-injection run.

## Source and regression checks

- `infra/azure/functions/live-poller/` — authenticated room activation, one queue-driven ESPN poll chain per active room, stable signatures, changed/heartbeat dispatch, and stalled-chain recovery.
- `app/api/internal/live-ingest/route.ts` — token-protected Azure-to-DO ingress.
- `workers/factsport-live-match-fanout.mjs` — hibernatable room, Azure liveness watchdog, direct ESPN fallback, signatures and fan-out.
- `app/api/media/live/matches/[id]/stream/route.ts` — canonical same-origin stream gate.
- `app/utils/liveFetcher.ts` — one browser-tab channel per fixture and slow fallback.
- `lib/live/live-score-fanout.mjs` — protocol, payload, change signatures, heartbeat and retry helpers.
- `tests/live-score-fanout.test.mjs` — mode isolation, unchanged/clock-only suppression, fresh snapshots, retries, and 10,000-socket single-poll fan-out check.

## Verification and boundary

The Azure poller test suite now passes 5/5, including checks that clock-only and irrelevant ESPN metadata changes do not cause extra DO ingests. The base architecture commit also passed 389 repository engine tests, TypeScript, Vinext production build, `cf deploy --dry-run --provision=false`, and GitHub's isolated verification/native build. The final signature-tightening commit passed the focused Function tests and JavaScript syntax checks locally. The Azure Functions Core Tools host is unavailable in this environment, so runtime registration, actual ESPN calls, Azure Storage queue/table behavior, and Cloudflare-to-Azure delivery still require the consolidated staging run. Local success does not prove production cost or 10,000-connection behavior without measuring deployed resources.

## Follow-up — hosting and account cost controls (2026-12-07)

- Run Node.js 24 on Azure Functions **Flex Consumption, On-Demand**, with Always Ready set to zero. Linux Consumption is limited to Node.js 22, so it is not the durable Node 24 target. Current Flex on-demand grant is 250,000 executions and 100,000 GB-seconds per subscription each month; excess execution and compute are metered separately, and Azure Storage transactions are additional. A two-hour active fixture uses about 2,400 queue-trigger executions; the app-wide one-minute recovery timer uses about 43,200 monthly executions. Startup credit can absorb usage above the shared grants. See [Azure Functions pricing](https://azure.microsoft.com/pricing/details/functions/) and [runtime support](https://learn.microsoft.com/azure/azure-functions/functions-versions).
- The healthy path adds about 120 DO ingress requests per two-hour fixture, plus meaningful data changes and one handshake per viewer/tab/match. Current published DO request allowances are 100,000/day on Workers Free or 1 million/month included on Workers Paid, then $0.15/million requests. Outgoing WebSocket messages do not add request charges; DO execution time during a fan-out still applies. Hibernatable sockets avoid idle duration billing. See [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).
- These allowances are account-wide and may already be consumed by other projects. The calculation describes only this live path; the consolidated staging run must compare actual Cloudflare DO requests/duration/storage and Azure Functions, Table, Queue and logging meters against account totals before cutover.

Per the owner's sequencing decision, do not stage, deploy, change a scheduler, alter DNS, or cut over yet. After all Media work is complete, include this path in the single coordinated Media staging run. That run should load-test 10,000 concurrent viewers on one fixture and viewers spread over simultaneous fixtures; measure Durable Object CPU/duration, connection errors, p95 update delay, alarm/storage usage, actual provider poll count, browser disconnect/reconnect and terminal completion. The documented 32,768 hibernatable-socket ceiling is a hard per-object bound, not a promise that 32,768 connections fit this room's workload.
