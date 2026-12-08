# M159 — Match timeline semantics and unknown minutes

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- ESPN commentary no longer turns a missing event time into the invented minute `0`.
- Timeline minute formatting accepts valid numeric or string minute values and shows an unavailable marker for malformed or absent time.
- Event rows now form an accessible labeled list. Unknown team-side values remain centered rather than being assigned to the away team, and missing text uses explicit fallback labels.
- Added source regression checks for the no-zero fallback, minute validation and list semantics.

## Release boundary

This does not verify live ESPN commentary completeness or exact event ordering, and it does not replace the pending browser and assistive-technology review. No staging deployment is included.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 398/398 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer, middleware deprecation, sourcemap and route-classification warnings remain.
- Exact-head GitHub CI is pending.
