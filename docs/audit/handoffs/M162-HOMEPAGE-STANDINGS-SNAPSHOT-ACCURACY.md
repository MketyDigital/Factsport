# M162 — Homepage standings snapshot accuracy

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and verification complete; browser acceptance remains open.

## Change

- Removed unsupported top-four and last-three qualification/relegation color cues from the homepage mini standings. The read model supplies positions and points but does not supply verified competition movement rules.
- Rebuilt the compact standings as a semantic table with a caption, scoped headers and team row headers. Invalid/missing integer values stay unavailable rather than rendering `NaN` or a false zero.
- Added explicit unavailable states for missing standings, unsupported league mappings and the Champions League's group/knockout format. Users can reach the complete standings from each state. Unknown league names no longer default to Premier League data, and disabled production readers no longer leave the Standings tab blank.
- Added an accessible loading status and replaced the unsupported “Season Break” guess with a neutral no-fixtures message.
- Added source checks for the table structure, removed movement styling, safe mapping, unavailable states and homepage loading/empty states.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 402/402 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer and route-classification warnings remain.
- Exact-head isolated verification passed: run `47975323998`.
- Exact-head native Vinext build passed: run `47975323859`.

## Release boundary

This source increment does not complete M74-B. Actual provider population, season/group correctness, responsive browser review, screen-reader review, AdSense and performance acceptance remain in the consolidated Media gate. No staging deployment is included.
