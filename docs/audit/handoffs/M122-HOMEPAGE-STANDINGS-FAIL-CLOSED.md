# M122 — Homepage mini-standings fail-closed data boundary

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Source head:** `d20a5a5080aeeab80b9af0aa1df154b0403dee66`
**Status:** Source, local checks, exact-head isolated verification and native build passed. Protected staging deployed the Worker and passed DB preflight, but its unrelated protected newsroom search query returned HTTP 404; full staging acceptance is not claimed.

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
- Exact-head isolated verification [46976152820](https://github.com/MketyDigital/Factsport/actions/runs/46976152820) and native Cloudflare build [46976152836](https://github.com/MketyDigital/Factsport/actions/runs/46976152836) passed.
- Protected staging run [46976152848](https://github.com/MketyDigital/Factsport/actions/runs/46976152848) built/deployed the protected staging Worker and passed DB preflight and initial homepage, `/matches`, `/news`, and search-form checks, then failed because the protected newsroom search query returned HTTP 404. It produced no visual artifact. The follow-on exact product tree `c403ffa875c5e1c86e9d0a84cca04fc76d3faf4d` passed the same protected search query and full 36-state browser capture with zero serious axe findings in [46977219506](https://github.com/MketyDigital/Factsport/actions/runs/46977219506), confirming the 404 was transient. This browser capture was not an RSS route assertion; a dedicated `/feed.xml` check was added to the follow-on workflow.

## Boundary

This correction does not enable `FACTSPORT_COMPETITIONS_BACKEND`, apply migrations, provision database grants, or prove real competition data. It removes an unsafe silent fallback. The public homepage may omit mini standings until the V2 competition reader is enabled and accepted. No production database, environment setting, route, or worker was changed.

M119 production Media gates remain: representative sports data/freshness/cache/load evidence; real Entra editor and author/reviewer/publisher journey; public rights/provenance and revocation; complete browser/accessibility/performance/crawler acceptance; owner-confirmed AdSense/legal/consent state; isolated V2 PITR restore; route separation and rollback rehearsal; and Vercel status ownership. Maintain Media → TV → Prediction release order and preserve free-play Prediction through Media and TV.
