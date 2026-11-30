# M113 — Protected staging checks for search and match sharing

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** exact-head verification, protected route smoke and basic database-backed search request passed; deeper journey acceptance remains open.

## Change

- Extended `.github/workflows/v2-app-staging.yml` to request the protected `/search` route and assert that its GET form renders.
- Added a protected `/search?q=football` smoke request to exercise the server-side editorial search query as well as the form.
- Extended the existing canonical match-detail probe to require the visible `Share match` control while retaining the existing check that no Prediction or bookmaker UI appears on Media.
- This uses the current protected staging Worker and short-lived CI token. It does not change production routing or touch the real live host.

## Verification limits

- The `/search` probe checks page/form rendering, not query result accuracy or database performance. Search still needs a query-plan/latency check against the staging corpus.
- The match-share assertion checks server-rendered control presence, not native mobile share, clipboard permissions, crawler metadata or visual quality.
- Exact head `868e69fd684c672bf5c176f595fa2cc35ffa12df` passed isolated verification [46398059901](https://github.com/MketyDigital/Factsport/actions/runs/46398059901) and protected staging [46398059849](https://github.com/MketyDigital/Factsport/actions/runs/46398059849). That run passed engine regression, TypeScript, native Worker build, temporary-protected deployment, deny-by-default, and the `/search` form/match-share assertions; job logs contain both success messages.
- The follow-up exact head `9a09df4806011cb51199bfd200077faeecabd0e1` passed isolated verification [46398889108](https://github.com/MketyDigital/Factsport/actions/runs/46398889108) and protected staging [46398889171](https://github.com/MketyDigital/Factsport/actions/runs/46398889171). The workflow log confirms `/search?q=football` returned the results view, exercising the configured server-side editorial query path.
- The query smoke does not measure relevance or latency under load; mobile share, clipboard, crawler and screenshot review remain open.
- The smoke checks page rendering only. Search query accuracy/performance, mobile share/clipboard behavior, screenshot review and social-crawler metadata remain unverified.
- `git diff --check` passed locally.
- No production deployment, DNS, database, provider, Ads or social account change.

## Rollback

Revert the two added protected staging assertions if they prove incompatible with a supported staging configuration. Keep the features themselves independently gated and fail-closed.
