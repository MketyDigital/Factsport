# M147 — Live page status classification

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source change and local verification complete. No staging deployment.

## Change

- The `/live` page now uses the shared match-status helpers for live, finished and scheduled classification instead of maintaining duplicate local status lists.
- `PAUSED` and `SUSPENDED` fixtures remain in live status treatment. Unrecognized states are labeled `STATUS UNCONFIRMED`, use no scheduled kickoff label, and do not display unverified scores.
- The shared large score card now preserves missing scores as `–` rather than fabricating `0`, and distinguishes unknown state from scheduled and finished states.
- Regression assertions cover shared classification, unknown-state handling and null-safe large scores.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This changes public Media labels and score display only. It does not change provider ingestion, match data, live update cadence or media permissions. Provider coverage/freshness and the consolidated Media acceptance gate remain open.
