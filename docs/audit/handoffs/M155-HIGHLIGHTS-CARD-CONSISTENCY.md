# M155 — Highlights card consistency

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI and visual/browser acceptance remain open.

## Change

- Replaced duplicated first-half/second-half highlight markup with one responsive card component and removed the empty grid row.
- Added a visible keyboard focus ring and an accessible label for approved external links that open a new tab.
- Made team logos decorative within the linked card and kept missing/undefined scores and invalid dates from showing misleading values.
- Added regression coverage for one card structure, keyboard focus and complete-score requirements.

## Verification

- `npm run test:engine`: 397 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Release boundary

This is a source-only visual/accessibility pass. Existing rights-filtered read adapters and approved external-host policy remain the source of public highlight records. Both exact-head GitHub workflows passed. Rights provenance, real published-data behavior, keyboard review and responsive browser acceptance remain open. No staging deployment is included.
