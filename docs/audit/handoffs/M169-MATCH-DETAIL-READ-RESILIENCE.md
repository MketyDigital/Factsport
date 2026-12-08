# M169 — Match detail and player read resilience

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation complete; exact-head CI and consolidated browser/data acceptance remain open.

## Change

- `/match/{id}` now distinguishes a rejected canonical lookup from a successful lookup with no matching fixture. Database errors show an accessible temporary-unavailable page with a route back to fixtures; a confirmed missing match remains a 404. Unavailable metadata is noindex.
- Metadata and page rendering treat playback as supplemental. A playback-reader failure no longer blocks match information or creates a misleading missing-match result.
- Recent-form reads for the two teams run independently. An ESPN-enrichment error falls back to the canonical PostgreSQL projection without inventing live values.
- The ticker fixture window and announcement settings are optional. Their errors no longer reject the match page; a visible status explains when supplemental match data could not load.
- Invalid match start timestamps are omitted from SportsEvent JSON-LD instead of causing `toISOString()` to throw.
- `/embed/{id}` now distinguishes a failed match lookup from a confirmed missing fixture. Playback mode and announcement settings resolve independently.
- Added seven source regression tests for the failure boundaries, the 404 distinction, and invalid timestamps.

## Verification

- Focused tests: 7 passed, 0 failed.
- `git diff --check`: passed.
- `npm run test:engine`: 420 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing import-optimization, sourcemap, middleware-deprecation and route-classification warnings remain.
- Exact-head isolated verification `48023365722` and native build `48023365440` passed on source commit `a7649d7827390e95914fbc9c75f068ebcf939500`.

## Release boundary

This is a source-only resilience change. It adds no migration and performs no staging or production operation. It does not prove that streams are available or licensed, nor does it close the remaining M74/M119 data, rights, AdSense, browser, recovery or rollback gates. The owner-directed consolidated Media staging window remains the next release verification step after all Media source work is complete.
