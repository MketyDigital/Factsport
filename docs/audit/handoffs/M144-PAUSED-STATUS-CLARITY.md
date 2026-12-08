# M144 — Paused match status clarity

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source change and local verification complete; consolidated Media staging gate remains closed.

## Change

- The match header, featured match cards, Goal Rush ticker and shared live score labels now distinguish `PAUSED` and `SUSPENDED` from half-time.
- Paused and suspended matches retain live subscriptions and live-match classification, while their visible state uses an amber, non-pulsing label. The match header and score labels suppress the advancing clock while paused.
- Added a regression assertion for status labels and paused-state styling. Half-time continues to use the canonical classifier.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed build output and restored the generated `next-env.d.ts` after verification.

## Release boundary

This corrects status presentation only. It does not change provider status arbitration, polling cadence, fixture data, database writes or scheduler behavior. Provider coverage/freshness and the broader M74 browser, accessibility, rights, AdSense and rollback acceptance remain open. No deployment or staging change is included.
