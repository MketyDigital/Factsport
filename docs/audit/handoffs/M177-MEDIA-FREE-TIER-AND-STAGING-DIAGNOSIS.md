# M177 — Media Free-tier guard and staging homepage diagnosis

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: Latest staging attempt is blocked. App build/verification passed on the exact head, while the app staging run is still in progress. ESPN preview run 22 exposed a SQL syntax error in the new read-only query; the cause was an explanatory JavaScript comment accidentally placed inside the SQL template. That is corrected for an immediate preview rerun. Production cutover remains blocked.

## Current evidence

- Earlier staging run [48349304245](https://github.com/MketyDigital/Factsport/actions/runs/48349304245) on commit `9caabe0a3845d45e86910628420183bfc7ee21fa` passed health, PostgreSQL/Hyperdrive, Entra, and poller handoff checks, then failed its authorized homepage smoke with HTTP 404.
- The consolidated rerun [48364593423](https://github.com/MketyDigital/Factsport/actions/runs/48364593423) on commit `57925867f24f3747782fa5007d4da8700e28fb9f` passed the protected root, matches/news/API checks, read-only database preflight, browser visual audit (40 captures), and recorded zero serious axe findings. It deployed only the separate staging Worker.
- Follow-up app deployment [48366635483](https://github.com/MketyDigital/Factsport/actions/runs/48366635483) on commit `28f8cd9803d3c22da0438e0324e4675383999735` also passed build, root, matches/news, and database checks, but its RSS smoke returned HTTP 404 once; this is a post-deploy staging inconsistency because the prior exact-head run passed the same route. The smoke now retries and records only response content type and a bounded body prefix to distinguish route/auth failures from propagation.
- The next app run [48367997978](https://github.com/MketyDigital/Factsport/actions/runs/48367997978) on commit `4b8ef45f7272d37519371adf04b524150f1bbe43` passed the earlier checks and retried RSS successfully, then failed the homepage gate. Its sanitized diagnostic showed authorized `/` and unauthenticated `/` both returning the same 9-byte plain 404 from Cloudflare edge DFW. The staging gate now checks the authorized homepage first, checks anonymous denial after, then repeats the authorized request with bounded retries. It continues to require anonymous HTTP 404 and authorized HTTP 200 with Matches navigation.
- The staging run used the West US Flex live-poller URL `https://factsportv2stg693b87c2.azurewebsites.net/api/media/live-room` with Azure primary disabled. Production routes and DNS were untouched.
- The separate read-only ESPN fixture-link preview [48367987417](https://github.com/MketyDigital/Factsport/actions/runs/48367987417) returned HTTP 503 with `TypeError` at `fixture_query` after replacing the problematic array filter with `sql.join`; cleanup passed. The next patch builds the `IN (...)` clause only from the module-owned competition allowlist using escaped SQL literals, and applies the same construction to score parity. The query remains read-only and the runtime checks for database `factsport_v2` and role `factsport_v2_reader` before fetching.
- Preview run [48370781233](https://github.com/MketyDigital/Factsport/actions/runs/48370781233) confirmed the allowlist fragment no longer throws a Cloudflare 1101 or `TypeError`, but PostgreSQL returned syntax code `42601` at `fixture_query`: the explanatory JavaScript `//` comment was inadvertently embedded in the SQL template. The comment is now outside the query. The allowlist remains a code-owned, escaped SQL fragment and the preview still uses the restricted reader role with no writes.
- Exact-head app staging run [48370780889](https://github.com/MketyDigital/Factsport/actions/runs/48370780889) is running against commit `0d851b3e12d90a8ad6c3c572626b71bcc7867dad`; its final root, RSS, route and visual outcomes are not yet recorded here.
- Isolated verification [48367987265](https://github.com/MketyDigital/Factsport/actions/runs/48367987265) and native build [48367987280](https://github.com/MketyDigital/Factsport/actions/runs/48367987280) passed on the prior exact head. The latest edited preview workers pass `node --check`; the next `[stage-media]` commit will run the complete staging gates again.
- The successful browser artifact [16314654188](https://github.com/MketyDigital/Factsport/actions/runs/48364593423/artifacts/16314654188) has 40 route/viewport captures, zero horizontal overflow/runtime errors, zero serious axe findings, and passing keyboard tab loops. Its sample Everton–Coventry fixture is dated Nov 6 and visibly marked “status needs confirmation”; it is not evidence of fresh provider data. Fresh real-data coverage remains an acceptance gate.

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

1. Pass the corrected ESPN preview, then run the new `[stage-media]` head and require the protected root, public-feed retry, authorized Media routes, and visual/accessibility gates to pass while anonymous routes remain denied.
2. Pass both read-only ESPN previews with the `factsport_v2_reader` role and zero writes; verify candidate matching and score-parity results against representative current fixtures.
3. Confirm current fixture freshness and provider coverage; review rights-cleared media behavior, live-room fallback, and AdSense eligibility on the staged Worker. The old screenshot fixture is intentionally unconfirmed.
4. Complete the legacy parity checklist for news, match center, Goal Rush, social previews, Factsport player, live studio/audio/video, tournament completeness, and admin media operations. Keep production scheduler enablement and cutover blocked until the legacy schedule is retired, the Free-tier call limits are enforced, and each staged acceptance gate is reviewed. TV and Prediction remain sequenced after Media cutover.

The staging workflow can be dispatched manually with the existing Cloud Shell command in M176. A commit titled with `[stage-media]` is also an explicit one-shot trigger for the same staging-only workflow; its default keeps Azure primary disabled.
