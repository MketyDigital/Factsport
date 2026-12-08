# M142 — Shared match status across Media surfaces

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source change in progress; consolidated staging remains gated on completing Media source work.

## Change

Homepage sorting, dashboard match selection, featured cards, Goal Rush, compact fixture rows and live score labels now use the shared match-phase classifiers in `lib/media/match-phase.ts`. This keeps provider statuses such as paused and suspended in the live state across Media instead of treating them as upcoming fixtures.

The shared classifier now exposes a halftime check for widgets that need an explicit HT label. Featured and compact match cards display kickoff only for known scheduled states. Unknown and cancelled states retain their status label, while scores appear only for live or finished matches and missing score values remain unknown.

## Verification

- The existing Media and poller regression tests were updated to expect the shared classifier and cover its use across Media surfaces.
- `npm run test:engine`: 391 passed, 0 failed.
- `npm run typecheck`: passed with build-generated Cloudflare type files removed.
- `npm run build:vinext`: passed. Existing import-optimization, sourcemap, middleware-convention and large-client-chunk warnings remain.

## Release boundary

This completes a status-consistency increment within M74. It does not complete M74 match center, homepage, tournament, social preview, accessibility, real provider freshness, AdSense, rights, restore or rollback acceptance. Follow the current ROADMAP instruction to finish the Media source scope before the consolidated staging run. No scheduler, database, deployment, production route or DNS changes are included.
