# M154 — Newsroom search and card consistency

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI and visual/browser acceptance remain open.

## Change

- Added an accessible search form on `/news` that sends queries to the existing server-side search for published editorial coverage.
- Unified the article grid under one responsive card style, excerpt treatment and visible keyboard focus ring.
- Removed the split first-half/second-half card markup and added regression coverage for the search entry and card structure.
- Updated the M74 handoff to record the source-level work while keeping mobile/desktop review and data acceptance open.

## Verification

- `npm run test:engine`: 396 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This adds a newsroom search entry and consistent card source. Search results continue to use the published PostgreSQL editorial projection and show the existing backend-readiness message when unavailable. Both exact-head GitHub workflows passed. Article-page, highlights, mobile/desktop browser and overall Media acceptance remain open. No staging deployment is included.
