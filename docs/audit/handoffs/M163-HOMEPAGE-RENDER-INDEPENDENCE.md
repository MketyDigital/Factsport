# M163 — Homepage render independence

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and CI verification complete; browser acceptance remains open.

## Change

- Removed the client-side `/api/settings` request and unused `featuredMatchId` state from `HomeDashboardClient`. The fixture grouping effect now runs when the server-provided match props arrive, rather than waiting for public settings.
- Kept `/api/settings` for `PublicMediaAnnouncement`, where it reads public Media announcement fields. The API route remains scoped and excludes Prediction affiliate settings.
- Updated the homepage read-path regression test to assert that match rendering does not fetch the settings endpoint while announcements continue to use it.
- The admin-selected `featured_match_id` remains unconnected to the featured match query. Current ranked `is_featured` rows continue to drive the hero cards; this is an open read-model integration requirement.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 402/402 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer and route-classification warnings remain.
- Exact-head isolated verification passed: run `47976268694`.
- Exact-head native Vinext build passed: run `47976268562`.

## Release boundary

This is a source-only homepage latency change. M164 separately reconnects the featured-pointer read model, with its migration held for the consolidated staging window. No staging deployment is included.
