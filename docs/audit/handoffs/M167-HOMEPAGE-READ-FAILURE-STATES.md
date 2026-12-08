# M167 — Homepage read failure states

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and exact-head CI complete; browser acceptance remains open.

## Change

- Catch failures in the PostgreSQL-backed homepage editorial, highlight and featured-fixture reads so an unavailable secondary view does not reject the whole homepage render.
- Catch a failed PostgreSQL match-window read and pass an explicit unavailable state to the homepage client.
- Keep the empty-schedule state distinct: a successful query returning no fixtures continues to show a neutral “No fixtures available right now” message.
- Add a user-facing retry instruction when the match feed could not be loaded and source regression coverage for guarded reads and both states.

## Verification

- `git diff --check`: passed.
- `npm run test:engine`: 405 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- Exact-head isolated verification `47980661722` and native build `47980661760` passed.

## Release boundary

This is a source-only resilience change. It adds no migration and performs no staging or production operation. It does not establish that match data is current or that the broader Media release gates are complete. Browser and real-data acceptance remain part of the consolidated Media review.
