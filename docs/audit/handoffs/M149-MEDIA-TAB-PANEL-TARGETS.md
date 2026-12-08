# M149 — Media tab panel targets

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; manual browser acceptance remains open.

## Change

- `StatsLineupsTabs` keeps a labeled `tabpanel` target in the DOM for both Match Stats and Starting XI. The inactive panel is hidden and its content is not mounted.
- League and team match views keep labeled Fixtures and Results panel targets present in both branches. The inactive panel is hidden and only the selected list content is mounted.
- Added regression assertions for each tab-to-panel relationship and inactive panel visibility.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only accessibility correction. It does not change data sources, match status, ingestion, scheduling, or deployment. Real keyboard and screen-reader acceptance remains open for the consolidated Media staging review. No staging deployment is included.
