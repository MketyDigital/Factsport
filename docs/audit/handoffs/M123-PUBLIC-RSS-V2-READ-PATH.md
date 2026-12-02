# M123 — Public RSS uses the V2 editorial read model

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Source head:** `8ac5823e94633d59a1faabc0d9ceddabea530446`
**Status:** Source, local checks, exact-head isolated/native build and protected staging/browser capture passed.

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
- Exact-head isolated verification [46977219459](https://github.com/MketyDigital/Factsport/actions/runs/46977219459), native Cloudflare build [46977219617](https://github.com/MketyDigital/Factsport/actions/runs/46977219617), and protected staging/browser capture [46977219506](https://github.com/MketyDigital/Factsport/actions/runs/46977219506) passed. Staging verified the read-only DB preflight, public homepage, `/matches`, `/news`, `/search` and `/search?q=football`, 36 page/viewport captures, and zero serious axe findings.
- The follow-on staging workflow revision at `972b40970df5c6945d200251c2b24eb2e9a1901d` directly requested `/feed.xml` and confirmed HTTP 200, `application/rss+xml`, and the RSS 2.0 root. Its full protected staging workflow completed successfully; it verified the DB preflight, route checks including `/search?q=football`, 36 viewport/page captures, and zero serious axe findings. This confirms RSS runtime behavior under protected staging, not crawler delivery or feed availability on production.
- The parent M122 staging search query returned HTTP 404 once, then passed on this subsequent exact product tree, so it is recorded as transient rather than an unresolved route failure.

## Boundary

This does not enable the editorial backend, make the feed available in production without its flag, confirm feed crawler behavior, or establish rights/publisher readiness. No production database, route, environment setting, or legacy service was changed. M119 cutover gates and Media → TV → Prediction order remain active.
