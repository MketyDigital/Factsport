# M163 — Homepage render independence

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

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
- Exact-head GitHub CI is pending.

## Release boundary

This is a source-only homepage latency change. It does not close M74-B or the separate featured-pointer integration. No staging deployment is included.
