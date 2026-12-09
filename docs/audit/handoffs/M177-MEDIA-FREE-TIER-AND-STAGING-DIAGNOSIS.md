# M177 — Media Free-tier guard and staging homepage diagnosis

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: Consolidated staging app verification passed. A separate read-only ESPN fixture-link preview still returns HTTP 500 and must pass before Media cutover. Production cutover remains blocked.

## Current evidence

- Earlier staging run [48349304245](https://github.com/MketyDigital/Factsport/actions/runs/48349304245) on commit `9caabe0a3845d45e86910628420183bfc7ee21fa` passed health, PostgreSQL/Hyperdrive, Entra, and poller handoff checks, then failed its authorized homepage smoke with HTTP 404.
- The consolidated rerun [48364593423](https://github.com/MketyDigital/Factsport/actions/runs/48364593423) on commit `57925867f24f3747782fa5007d4da8700e28fb9f` passed the protected root, matches/news/API checks, read-only database preflight, browser visual audit (40 captures), and recorded zero serious axe findings. It deployed only the separate staging Worker.
- Follow-up app deployment [48366635483](https://github.com/MketyDigital/Factsport/actions/runs/48366635483) on commit `28f8cd9803d3c22da0438e0324e4675383999735` also passed build, root, matches/news, and database checks, but its RSS smoke returned HTTP 404 once; this is a post-deploy staging inconsistency because the prior exact-head run passed the same route. The smoke now retries and records only response content type and a bounded body prefix to distinguish route/auth failures from propagation.
- The staging run used the West US Flex live-poller URL `https://factsportv2stg693b87c2.azurewebsites.net/api/media/live-room` with Azure primary disabled. Production routes and DNS were untouched.
- The separate read-only ESPN fixture-link preview [48364593222](https://github.com/MketyDigital/Factsport/actions/runs/48364593222) failed its protected request with HTTP 500 after eight attempts. Its temporary Worker deletion passed. Diagnostics in [run 48366635541](https://github.com/MketyDigital/Factsport/actions/runs/48366635541) confirmed Cloudflare 1101 (uncaught Worker exception). The handler now guards every request stage and suppresses pool-close errors; logs expose only a short non-JSON response prefix when needed. A source audit found the same parameterized `sql.array` filter pattern previously associated with 1101 in the ESPN writer. The read-only reconciliation and score-parity previews now build safely parameterized `IN (...)` lists with `sql.join`; exact-head rerun is required to confirm the fix.

## Football-data Free-tier guard

The current Free tier allows 12 competitions and 10 requests/minute. The supported codes are `CL, PPL, PL, DED, BL1, FL1, SA, PD, ELC, BSA, WC, EC`; coverage is confirmed on [Football-data Free coverage](https://www.football-data.org/coverage). The v2 import/result paths now use exactly that allowlist, and the standings worker does not call the paid `/scorers` endpoint.

All Football-data calls share the single serial Logic Apps sports workflow: results no more than once each five minutes; fixtures twice daily; standings every 30 minutes. HTTP retries are disabled. Eight-second waits run after success, failure, or timeout, including after the result call before subsequent Football-data work. This caps the designed request stream at no more than eight calls in any rolling minute, below the documented Free-plan 10 calls/minute limit ([API throttling policy](https://docs.football-data.org/general/v4/policies.html)). The Logic App template remains disabled by default. Do not enable it in production until the existing legacy scheduler is retired and the source handoff is verified.

## Verification before staging

On the clean remote-head worktree plus these changes:

- `npm run test:engine`: 437/437 passed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed.
- Azure Logic Apps template JSON validation and `git diff --check`: passed.

## Remaining Media release gates

1. Pass the repaired read-only ESPN fixture-link preview and confirm its database role remains `factsport_v2_reader` with zero writes.
2. Resolve the intermittent staging RSS 404 with the next bounded diagnostic smoke and confirm authorized `/feed.xml` returns the PostgreSQL-backed XML response.
3. Review the uploaded visual capture artifact and confirm real-data coverage, rights-cleared media behavior, live-room fallback, and AdSense eligibility settings on the staged Worker.
4. Verify all required Media features against the legacy parity checklist, including news, match center, Goal Rush, social previews, player, and live studio/audio/video paths. Keep production scheduler enablement and cutover blocked until the legacy schedule is retired and every staged gate is reviewed. TV and Prediction remain sequenced after Media cutover.

The staging workflow can be dispatched manually with the existing Cloud Shell command in M176. A commit titled with `[stage-media]` is also an explicit one-shot trigger for the same staging-only workflow; its default keeps Azure primary disabled.
