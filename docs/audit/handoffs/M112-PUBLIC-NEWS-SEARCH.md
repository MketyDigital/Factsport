# M112 — Public newsroom search

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** exact-head CI and protected staging checks passed; DB performance and browser acceptance pending.

## Gap

The P3/M8 media parity plan explicitly includes search, but the public navigation and pages did not provide a newsroom search journey. The only existing search control was team filtering in the match browser.

## Change

- Added `/search` with a GET search form, responsive results cards, empty and backend-disabled states, and bounded result pagination.
- Added `searchPublicEditorialArticles` in the server-only PostgreSQL editorial adapter. It queries only `public.public_editorial_articles` (already published/rights-filtered), searches title, excerpt, category and tags, limits page size and offset, and strips wildcard characters from the query before constructing a bound `ILIKE` pattern.
- Added Search to the public Media navigation. Search pages are `noindex` and no ad slot is eligible on this route.
- Search is explicit submit, not autocomplete, so typing does not produce repeated server/database queries.

## Performance and correctness limits

- No DB migration/index was added. The query currently uses bounded page results but can scan the public editorial view. Measure query latency and query plan on isolated staging after the real schema is present; add a reviewed index or switch to PostgreSQL full-text search if the corpus/load requires it.
- Results are newsroom stories only; this does not search fixtures, live commentary, private drafts or user data.
- `FACTSPORT_EDITORIAL_BACKEND=postgres` is required. If not ready, the page shows an explicit not-enabled state instead of querying legacy Supabase in production.
- Browser/mobile keyboard and screen-reader acceptance remains open.

## Verification and rollback

- Exact head `a546f0be2f1be8ad6639931ddbe934fe1d5780ee` passed isolated verification [46397217208](https://github.com/MketyDigital/Factsport/actions/runs/46397217208), native Worker build [46397217156](https://github.com/MketyDigital/Factsport/actions/runs/46397217156), and protected staging deployment/deny-by-default [46397217247](https://github.com/MketyDigital/Factsport/actions/runs/46397217247).
- Follow-up exact head `9a09df4806011cb51199bfd200077faeecabd0e1` passed regression/TypeScript and protected staging run [46398889171](https://github.com/MketyDigital/Factsport/actions/runs/46398889171). The staging job issued `/search?q=football` and confirmed the search-results response rendered through the editorial backend.
- These checks prove a basic parameterized query returns a rendered results page, not relevance quality, query-plan cost, latency under load or browser navigation/accessibility. `git diff --check` passed locally.
- Rollback: revert the search route, navigation link and adapter method. No database or production configuration change is required.

## Status

**SOURCE PREPARED** — runtime search, performance and release acceptance remain open.
