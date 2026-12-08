# M146 — Match-tab focus recovery

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local checks passed; manual browser acceptance remains open.

## Change

- `MatchMobileHub` records focus on each tab and within its panel.
- If the selected Table tab becomes unavailable when the match finishes, focus moves to the selected Stats tab when removing the tab or panel has returned focus to the page body.
- The same recovery applies if the selected Live Chat tab becomes unavailable. Focus is not moved when the browser has focus elsewhere or another page control remains focused.
- Added regression assertions for focus tracking and guarded focus restoration.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Remaining acceptance

Source checks do not establish how each browser handles focus when a panel is hidden or a selected tab is removed. Confirm the finished-match transition with keyboard-only interaction and a screen reader during the consolidated Media staging window. No staging deployment is included.
