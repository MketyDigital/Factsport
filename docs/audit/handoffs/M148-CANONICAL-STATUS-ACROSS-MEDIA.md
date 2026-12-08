# M148 — Canonical match status across Media

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; no staging deployment.

## Change

- Added `isPausedMatchStatus` to the shared lifecycle classifier and used it for pause/suspension labels. Half-time, paused and suspended states now use the same calm amber treatment across the scoreboard, featured cards, Goal Rush ticker, league match cards and embedded article cards.
- Replaced duplicated match lifecycle lists in `/live`, tournament status, live standings, league match cards, chat polling, embedded match cards, and both live score routes with the shared helpers.
- The live match cache now applies the three-second live TTL to the canonical live-state set, including PAUSED and SUSPENDED.
- Unknown fixtures on the live and league pages are labeled unconfirmed and do not display scheduled kickoff or result scores. Large score cards preserve missing values as `–`.
- Live standings only apply in-play points when both scores are valid numeric values; they no longer substitute zero for missing scores.
- Updated regression checks for the shared classifier and cache behavior.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only correctness pass. It does not alter provider precedence, ingestion data, media permissions, database writes or scheduler configuration. Provider freshness/coverage and the consolidated Media browser, rights, AdSense and rollback acceptance remain open. No staging deployment is included.
