# M157 — Match form and H2H accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- Added keyboard focus and `aria-expanded`/`aria-controls` semantics to the H2H recent-meetings disclosure.
- Made H2H counts reject malformed, negative, fractional and unsafe values; unknown outcome totals now display as unavailable instead of three zeroes.
- Made invalid meeting dates and scores explicit, and gated H2H bar transitions for reduced-motion visitors.
- Labeled team form sequences for assistive technology while hiding decorative result markers from its reading order.
- Added source regression coverage for the new accessibility and fallback behavior.

## Release boundary

The change uses the existing match/H2H and team-form inputs. It does not validate provider completeness, establish H2H source provenance, or complete browser, keyboard-only and screen-reader acceptance. No staging deployment is included.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 398/398 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer, middleware deprecation, sourcemap and route-classification warnings remain.
- Both exact-head GitHub workflows passed.
