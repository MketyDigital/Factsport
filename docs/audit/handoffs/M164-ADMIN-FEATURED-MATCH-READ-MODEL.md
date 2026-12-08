# M164 — Admin-selected featured match read model

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and local verification complete; exact-head CI pending.

## Change

- Added additive migration `0059_factsport_featured_match_pointer_read_model.sql`, which replaces only the safe `public_featured_matches` view. It exposes the `homepage_settings.featured_match_id` row with `is_admin_featured=true` and keeps the viewer's SELECT-only grant. No base-table grant or data write is introduced.
- Updated `listPublicFeaturedMatches` to read the new marker, include the selected row even when outside the routine date window, and order that row before other `featured_rank` matches.
- Updated homepage hero selection to preserve the curated row even if its kickoff is not today. Existing ranked fixtures still fill the remaining hero slots.
- Added regression coverage for the migration's exact view boundary and grant, the adapter query, and the homepage date-window override.

## Verification

- `git diff --check` passed.
- `npm run test:engine` passed: 403/403 tests.
- `npm run typecheck` passed.
- `npm run build:vinext` passed. Existing optimizer and route-classification warnings remain.
- Exact-head GitHub CI is pending.

## Release boundary

This is source-only. Migration 0059 is not applied. Apply and verify it only in the consolidated staging window after the Media source-review gate; production remains unchanged. Browser review, real-data verification and M74-B acceptance remain open.
