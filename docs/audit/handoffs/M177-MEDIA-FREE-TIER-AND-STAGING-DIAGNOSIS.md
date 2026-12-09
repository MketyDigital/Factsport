# M177 — Media Free-tier guard and staging homepage diagnosis

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: Source checks pass. The current staging app deploy is blocked on the authorized homepage smoke returning HTTP 404. Production cutover remains blocked.

## Current evidence

- Staging run [48349304245](https://github.com/MketyDigital/Factsport/actions/runs/48349304245), commit `9caabe0a3845d45e86910628420183bfc7ee21fa`, deployed the separate Cloudflare Worker and passed the protected health, PostgreSQL/Hyperdrive preflight, Entra start/callback, and optional Azure live-poller handoff checks.
- The only failure reached in that run was `GET /`: the authorized homepage did not render its Matches navigation (HTTP 404). The workflow previously stopped at this point without recording response type or body fingerprint.
- The unauthenticated staging root currently returns the expected no-store plain-text 404. The next staging run records only a sanitized body class, byte count/hash, selected response headers, and whether its authorized response matches the unauthenticated response. It never prints the homepage body or the temporary token.
- The staging run used the West US Flex live-poller endpoint `https://factsportv2stg693b87c2.azurewebsites.net/api/media/live-room` with Azure primary disabled. Production routes and DNS were untouched.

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

1. Diagnose and fix the authorized staging `/` 404 from the next sanitized run; keep this smoke strict.
2. Pass the protected `/matches`, newsroom, public API, and Playwright/accessibility checks and review the uploaded screenshots.
3. Confirm real-data coverage, rights-cleared media behavior, live-room fallback, and AdSense eligibility settings on the staged Worker.
4. Keep production scheduler enablement and cutover blocked until the legacy schedule is retired and the staged results are reviewed. TV and Prediction remain sequenced after Media cutover.

The staging workflow can be dispatched manually with the existing Cloud Shell command in M176. A commit titled with `[stage-media]` is also an explicit one-shot trigger for the same staging-only workflow; its default keeps Azure primary disabled.
