# M164 — Admin-selected featured match read model

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and exact-head verification complete; migration 0059 applied to staging by the automatic push workflow.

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
- Exact-head disposable PostgreSQL migration verification passed: run `47977016779`.
- Exact-head isolated verification passed: run `47977016845`.
- Exact-head native Vinext build passed: run `47977016857`.
- Staging migration run `47977016915` completed successfully and reports `appliedCount=1`, `totalMigrations=60`, `firstVersion=0`, `lastVersion=59`.

## Release boundary

Migration 0059 was applied to staging because the repository workflow ran automatically on the migration-file push. It replaces the public featured-match view and restores its SELECT grant; it does not write fixture data. The workflow's temporary migration Worker was removed after success. No app deployment or production operation occurred. M165 changes future staging migration pushes to no-op and gates actual application on manual dispatch. Browser review, real-data verification and M74-B acceptance remain open.
