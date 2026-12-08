# M168 — Public Media read-failure states

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation complete; exact-head CI and consolidated browser/data acceptance remain open.

## Change

- News listing and search now distinguish an unavailable editorial reader from a successful query with no published stories.
- Article rendering reports a temporary reader outage separately from a genuinely missing article. Optional upcoming-match recommendations fail independently and do not take down the article.
- Highlights, matches and competition pages preserve their normal page shell and show a retry-oriented unavailable state when their PostgreSQL reads fail. A valid empty result remains a distinct message.
- `/live` resolves its match-coverage and studio-settings readers independently. A failure in one does not hide successfully loaded content from the other.
- Standings already had separate empty and unavailable states; the regression suite records that behavior.
- Added eight source regression tests covering the public read-failure boundaries and user-visible states.

## Verification

- `git diff --check`: passed.
- `npm run test:engine`: 413 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing import optimization, sourcemap, middleware deprecation and route-classification warnings remain.
- Exact-head isolated verification `48006676043` and native build `48006676020` passed on source commit `e2eb5d6f2c7404853b9995a991a657b177d933b4`.

## Release boundary

This is a source-only resilience change. It adds no migration and performs no staging or production operation. It does not establish data freshness, provider breadth, rights or AdSense acceptance, browser/accessibility acceptance, or completion of the broader M74/M119 release gates. Keep the owner-directed single consolidated Media staging window in force.
