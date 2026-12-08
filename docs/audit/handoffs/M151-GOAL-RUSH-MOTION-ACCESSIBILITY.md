# M151 — Goal Rush motion accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; manual browser acceptance remains open.

## Change

- Added a visible, keyboard-focusable Pause/Play control for the automatically scrolling Goal Rush ticker.
- The ticker follows `prefers-reduced-motion` by default. A visitor can explicitly choose to resume motion; hovering the ticker still pauses it.
- Reduced-motion mode uses one static copy. The repeated visual copy used for the seamless moving loop is hidden from assistive technology and removed from keyboard interaction.
- The Goal Rush activity icon pulses only for visitors who allow motion.
- Added source regression assertions for the pause control, reduced-motion rule, and non-interactive duplicate copy.

## Verification

- `npm run test:engine`: 393 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only accessibility correction. It does not change the live-data subscription or match order. Keyboard interaction, reduced-motion behavior and ticker layout still need browser acceptance in the consolidated Media review. No staging deployment is included.
