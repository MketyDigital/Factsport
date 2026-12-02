# M125 — Stale scheduled match status guard

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Local implementation plus exact-head isolated verification, native Cloudflare build, and protected staging passed. Media production cutover remains no-go under M119.

## Finding

Manual inspection of M124's protected staging screenshots found the sample Everton vs Coventry City fixture dated 6 Nov 2026 still presented as `PRE_MATCH` on the 2 Dec staging run. The automated browser audit reported no overflow/runtime/serious axe findings, but that did not catch the stale sports status. This confirms provider freshness remains a real Media acceptance gate.

## Change

- Added a shared scheduled-match age check with a six-hour grace period. Only scheduled-like states (including `PRE_MATCH`, `SCHEDULED`, `PRE`, `NS`, `UPCOMING`, `TBD`, `TIMED`, and `DELAYED`) are eligible; live, final, postponed, cancelled, invalid-date and missing-date states are not rewritten.
- Match center now labels an overdue scheduled fixture **Status unconfirmed** and does not present it as an upcoming `VS` fixture.
- Stale fixtures do not receive an upcoming-lineup social card, automatic date-based player unlock, or accessible playback media from the server-side playback endpoint. Scores and final status are not inferred.
- Added regression coverage for the threshold, unaffected statuses, page/header behavior, and direct playback access.

## Local verification

- Focused RSS and stale-status tests: 5/5 passed.
- Full engine suite: 320/320 passed.
- TypeScript passed.
- Lint exited 0 with existing project warnings.
- Vinext production build passed with existing middleware/import/sourcemap/route-classification warnings.
- `git diff --check` passed.
- Exact head `baaaffe4b396071379e5373c8ff8191472e31755` passed isolated verification [46982675138](https://github.com/MketyDigital/Factsport/actions/runs/46982675138), native Cloudflare build [46982675246](https://github.com/MketyDigital/Factsport/actions/runs/46982675246), and protected staging [46982675013](https://github.com/MketyDigital/Factsport/actions/runs/46982675013).
- Staging completed its read-only database preflight and captured 36 page/viewport states with zero serious axe findings. The match route returned 200 at 320, 375, 768, and 1440px with no runtime errors or horizontal overflow. I inspected the 320px capture: the old fixture displayed **STATUS UNCONFIRMED / MATCH STATUS NEEDS CONFIRMATION** and no score or upcoming `VS` state. Artifact: [staging screenshots and findings](https://github.com/MketyDigital/Factsport/actions/runs/46982675013/artifacts/15660068337).
- The separate combined GitHub status still reports the `Vercel` context as failing; the Cloudflare workflows above passed. Vercel ownership/branch-protection relevance remains unresolved.

## Boundary

This is a fail-safe presentation and playback guard; it does not repair or mark provider/database rows as final, guess scores, or replace source freshness monitoring. Stage and production freshness/correctness still require representative data reconciliation and operational monitoring. No production data, route, credential, or configuration changed.
