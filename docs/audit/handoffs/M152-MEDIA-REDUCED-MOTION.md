# M152 — Reduced motion across live Media

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; manual browser acceptance remains open.

## Change

- Gated live-state pulses, loading spinners and chat/studio bounce cues behind Tailwind's `motion-safe` variant across Media match cards, live pages, standings, news, community chat, player and studio surfaces.
- The Factsport Player announcement marquee stops moving and wraps its announcement for visitors who prefer reduced motion.
- Added a source check to prevent unguarded pulse/spin/bounce classes from returning in the reviewed Media files.
- Removed stray command-output truncation notices from the top of the roadmap and production execution plan.

## Verification

- `npm run test:engine`: 394 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only motion accessibility pass. It preserves live status labels, scores, subscriptions, player playback and studio controls. The reduced-motion layouts and actual browser behavior remain part of the consolidated Media review. No staging deployment is included.
