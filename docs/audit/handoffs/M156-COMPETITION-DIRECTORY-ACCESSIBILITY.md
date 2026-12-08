# M156 — Competition directory accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- Added visible keyboard focus styles to the League Tables shortcut and competition cards.
- Limited card lift to visitors who allow motion and removed an empty spacer block from the directory layout.
- Kept competition data, directory entries, links and backend readiness behavior unchanged.
- Added a source regression check for focus, reduced-motion behavior and the removed spacer.

## Release boundary

This is a source-only accessibility and layout correction. It does not verify the directory against live competition coverage or close the responsive browser review. No staging deployment is included.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 397/397 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. The build reported existing Vinext/Lucide import-map and middleware deprecation warnings.
- Both exact-head GitHub workflows passed.
