# M165 — Staging migration manual gate

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** guard committed; push workflow verification complete.

## Change

- Changed `.github/workflows/v2-db-migrate-staging.yml` so its database job runs only for manual `workflow_dispatch` on `refactor/factsport-v2`. Migration-related pushes still start a skipped workflow run, which prevents an automatic staging database apply.
- Set the shared staging migration concurrency group to cancel an active run if a later run enters the group.
- This protects the owner-directed consolidated staging window: code commits that add migrations must not apply them automatically.

## Incident record

- M164 added migration 0059. That push triggered the prior automatic staging migration workflow `47977016915`, which completed before M165 was committed.
- Its job summary reports `appliedCount=1`, `totalMigrations=60`, `firstVersion=0`, and `lastVersion=59`. It applied only the new view/grant migration. The run did not deploy the application or write match data, and its temporary migration Worker was deleted.
- The M165 push triggered staging workflow `47977469082`, which was skipped as intended. The new gate did not retroactively cancel the earlier completed run.

## Verification

- Exact-head isolated verification passed: run `47977468852`.
- `git diff --check` passed.

## Release boundary

Migration 0059 is now present in staging. No additional staging migration or app deploy was run. Production remains unchanged. Full Media staging acceptance and cutover remain open for the later consolidated window.
