# M145 — Match-detail tab panel relationships

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local checks passed; interactive browser acceptance remains open.

## Change

- `MatchMobileHub` now keeps one `tabpanel` target in the DOM for each available tab, so every tab's `aria-controls` resolves to its associated panel.
- Inactive panels use the native `hidden` attribute and are excluded from the accessibility tree. Only the selected panel renders its chat, stats or standings content.
- The finished-match rule still removes the live Table tab and its panel together. Chat remains gated by `chatEnabled`.
- Regression coverage checks that both tabs and panel targets are rendered from the same available-tab set and that inactive panels are hidden.

## Verification

- `npm run test:engine`: 392 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing optimizer, sourcemap, middleware and route-classification warnings remain.
- `git diff --check`: passed.
- Removed generated build artifacts and restored `next-env.d.ts` after verification.

## Remaining acceptance

This closes a source-level `aria-controls` target gap. It does not verify actual arrow-key focus behavior, focus retention when the Table tab disappears, or screen-reader announcements. The M121 keyboard-only and screen-reader review remains open and should be covered in the consolidated Media staging acceptance window. No staging deployment is included.
