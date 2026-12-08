# M153 — Reduced motion for remaining Media transitions

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI and manual browser acceptance remain open.

## Change

- Gated remaining live-page, match-detail, player, studio, standings, chat and shared-shell entrance and ping animations behind `motion-safe`.
- Removed the equalizer height transition for visitors who request reduced motion while preserving its live audio state.
- Extended the Media visual regression checks to cover remaining public Media animation classes, including error and not-found surfaces.

## Verification

- `npm run test:engine`: 395 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only accessibility pass. Live scores, status text, chat, playback, voting and audio levels keep their data and behavior. Both exact-head GitHub workflows passed; reduced-motion and visual behavior still require manual browser review in the consolidated Media acceptance window. No staging deployment is included.
