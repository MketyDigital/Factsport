# M122 — Homepage mini-standings fail-closed data boundary

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Source change and regression coverage implemented; local regression, type, lint, and Vinext checks passed. Exact-head Cloudflare checks pending.

## Finding

The homepage `MiniStandings` server component used `listCurrentCompetitionStandings` only when `FACTSPORT_COMPETITIONS_BACKEND=postgres`. On every other environment it statically imported and queried the legacy Supabase client. Unlike the main homepage and other public V2 readers, the component had no production guard. A missing flag could therefore silently display legacy standings inside the public Media homepage.

## Change

- Keep the V2 PostgreSQL standings reader behind its explicit feature flag.
- For any non-development environment where that reader is not enabled, render no mini standings instead of querying legacy data.
- Keep the legacy Supabase reader only for local development and dynamically import it only on that path.
- Extend `tests/homepage-read-path.test.cjs` to assert the fail-closed guard and local-only lazy import.

## Verification

- `node --test tests/homepage-read-path.test.cjs tests/match-media-access.test.cjs`: 11/11 passed.
- `npm run test:engine`: 315/315 passed.
- `npm run typecheck`: passed.
- `npm run lint`: exit 0; existing project warnings remain.
- `npm run build:vinext`: passed with existing middleware/import optimization/sourcemap/route classification warnings.
- Exact-head isolated verification, native build and protected staging remain pending.

## Boundary

This correction does not enable `FACTSPORT_COMPETITIONS_BACKEND`, apply migrations, provision database grants, or prove real competition data. It removes an unsafe silent fallback. The public homepage may omit mini standings until the V2 competition reader is enabled and accepted. No production database, environment setting, route, or worker was changed.

M119 production Media gates remain: representative sports data/freshness/cache/load evidence; real Entra editor and author/reviewer/publisher journey; public rights/provenance and revocation; complete browser/accessibility/performance/crawler acceptance; owner-confirmed AdSense/legal/consent state; isolated V2 PITR restore; route separation and rollback rehearsal; and Vercel status ownership. Maintain Media → TV → Prediction release order and preserve free-play Prediction through Media and TV.
