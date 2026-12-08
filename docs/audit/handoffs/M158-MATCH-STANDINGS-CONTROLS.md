# M158 — Match-detail standings controls

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- Added keyboard focus and `aria-pressed` semantics to knockout stage buttons.
- Removed the selected stage from the data-fetch effect dependencies. A stage selection no longer reissues competition match and standings requests; the scheduled one-minute refresh remains.
- Guarded team matching when either name is absent, so an empty string cannot match every club in the table.
- Kept invalid/unknown scores and dates visibly unavailable and removed the fictional `Stadium Arena` venue fallback.
- Added source regression coverage.

## Release boundary

This remains a source-only match-detail improvement. It does not verify current provider coverage, the standings calculations against a live match, or mobile/desktop keyboard and screen-reader behavior. No staging deployment is included.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 398/398 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer, middleware deprecation, sourcemap and route-classification warnings remain.
- Both exact-head GitHub workflows passed.
