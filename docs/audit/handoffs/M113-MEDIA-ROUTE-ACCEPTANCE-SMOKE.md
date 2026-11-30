# M113 — Protected staging checks for search and match sharing

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** workflow source prepared; exact-head staging run pending.

## Change

- Extended `.github/workflows/v2-app-staging.yml` to request the protected `/search` route and assert that its GET form renders.
- Extended the existing canonical match-detail probe to require the visible `Share match` control while retaining the existing check that no Prediction or bookmaker UI appears on Media.
- This uses the current protected staging Worker and short-lived CI token. It does not change production routing or touch the real live host.

## Verification limits

- The `/search` probe checks page/form rendering, not query result accuracy or database performance. Search still needs a query-plan/latency check against the staging corpus.
- The match-share assertion checks server-rendered control presence, not native mobile share, clipboard permissions, crawler metadata or visual quality.
- The workflow runs engine regression, TypeScript, native Worker build, deployment and deny-by-default checks before its route probes. Exact-head results are pending.
- No production deployment, DNS, database, provider, Ads or social account change.

## Rollback

Revert the two added protected staging assertions if they prove incompatible with a supported staging configuration. Keep the features themselves independently gated and fail-closed.
