# M150 — League match tablist semantics

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; manual browser acceptance remains open.

## Change

- Moved the standings Table link from inside the league Fixtures/Results tablist to the selected-league heading row.
- The tablist now contains only its two tab controls. The Table link retains a visible label, an explicit accessible name, keyboard focus styling, and the same league-specific destination.
- Added a regression assertion that both league/team tablists contain no nested links.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only accessibility correction. It does not change match data, tab behavior, data sources or routes. Manual keyboard and screen-reader review remains open for the consolidated Media staging window. No staging deployment is included.
