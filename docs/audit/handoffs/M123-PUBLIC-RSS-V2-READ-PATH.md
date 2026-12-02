# M123 — Public RSS uses the V2 editorial read model

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Source implementation and local checks passed; exact-head isolated/native/staging checks pending.

## Finding

The public `/feed.xml` route still used the legacy Supabase client in every environment and selected entire news rows. This bypassed the V2 published-article view used by the newsroom, could expose draft or withdrawn legacy rows depending on RLS, and left unsafe XML interpolation for titles/descriptions.

## Change

- Use `listPublicEditorialArticles` when `FACTSPORT_EDITORIAL_BACKEND=postgres` is explicitly enabled. The adapter reads only the published, rights-filtered public editorial view.
- Outside local development, return a short `503` with `Retry-After` when the V2 editorial backend is not enabled or the read fails. Do not silently fall back to legacy data.
- Keep a dynamically imported, explicitly projected Supabase read only for local development.
- Escape XML values, convert markdown/HTML text to a bounded plain-text description, and omit records with missing slugs or invalid publication dates.
- Add source regression coverage for the backend boundary, projection, XML escaping, and publication-date validation.

## Verification

- `node --test tests/media-rss-read-path.test.cjs tests/homepage-read-path.test.cjs tests/match-media-access.test.cjs`: 13/13 passed.
- `npm run test:engine`: 317/317 passed.
- `npm run typecheck`: passed.
- `npm run lint`: exit 0 with existing project warnings.
- `npm run build:vinext`: passed with existing middleware/import optimization/sourcemap/route classification warnings.
- Exact-head isolated verification, native build and protected staging are pending. The protected staging newsroom search smoke failed on the parent head `d20a5a50` with HTTP 404 after initial routes and DB preflight passed; the next run should confirm whether that was transient or a reproducible blocker before interpreting the RSS staging result.

## Boundary

This does not enable the editorial backend, make the feed available in production without its flag, confirm feed crawler behavior, or establish rights/publisher readiness. No production database, route, environment setting, or legacy service was changed. M119 cutover gates and Media → TV → Prediction order remain active.
