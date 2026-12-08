# M166 — Homepage quick-link accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- Marked the lower Matches, Tables, News and YouTube cards as the named `Explore FactSport` navigation region.
- Added a visible keyboard focus ring to all four cards.
- Limited press scale and shadow transition effects to motion-enabled visitors and marked each icon decorative.
- Added a regression test for the navigation name, four routes, focus state, reduced-motion behavior and icon semantics.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 404/404 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer and route-classification warnings remain.
- Exact-head GitHub CI is pending.

## Release boundary

This is a source-only homepage accessibility increment. Full M74 responsive/keyboard/browser review remains open; no staging deployment is included.
