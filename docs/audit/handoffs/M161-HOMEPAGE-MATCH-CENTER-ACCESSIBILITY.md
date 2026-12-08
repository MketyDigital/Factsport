# M161 — Homepage match-center accessibility

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and CI verification complete; browser acceptance remains open.

## Change

- Marked the current For You or selected-league link with `aria-current="page"`, added visible keyboard focus and reduced-motion transition handling, and named the league navigation and Match Center section.
- Implemented a two-tab Matches/Standings widget with `tablist`, `tab`, and `tabpanel` relationships, selected and roving-tabindex state, and Arrow Left/Right plus Home/End keyboard navigation. Both panel targets remain present, while only the selected panel's content mounts to preserve the lazy standings render.
- Replaced the featured-match strip's invalid label on a generic container with a named section and keyboard-focusable labeled scrolling region. A missing live clock no longer displays “ON GOING”; a source-provided clock remains visible.
- Added source regression checks for league state, tab keyboard behavior and panel semantics, the featured scrolling region, and unknown-clock behavior.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 401/401 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer and route-classification warnings remain.
- Exact-head isolated verification passed: run `47974452927`.
- Exact-head native Vinext build passed: run `47974453026`.

## Release boundary

This is a source-only accessibility and data-presentation increment. Keyboard, screen-reader, responsive and visual browser acceptance remains part of the consolidated Media review. No staging deployment is included.
