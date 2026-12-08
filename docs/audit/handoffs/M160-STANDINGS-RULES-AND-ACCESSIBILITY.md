# M160 — Standings rule accuracy and accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and verification complete; browser acceptance remains open.

## Change

- Removed generic qualification and relegation bands based only on top-four and bottom-three rank. The standings page has no verified competition/season rule input, so these were unsupported claims.
- Kept provider-sourced position, statistics and form values; removed generic metadata copy about title and relegation battles.
- Added a caption for each table, explicit column headers and team row headers, a keyboard-focusable horizontal scroll region, focus styling for club links and current-league navigation semantics.
- Added a regression check for the absence of guessed zones and the accessible table structure.

## Release boundary

This remains a source-only standings correction. The page does not yet consume verified competition movement rules, and it does not complete mobile browser or assistive-technology acceptance. No staging deployment is included.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 399/399 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer, middleware deprecation, sourcemap and route-classification warnings remain.
- Exact-head isolated verification and native Vinext build passed (run IDs 47972984031 and 47972983996).
- Browser/screen-reader review remains open; no staging deployment is included.
