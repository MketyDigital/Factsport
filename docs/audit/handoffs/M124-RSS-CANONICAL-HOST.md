# M124 — RSS canonical Media host isolation

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Source guard and focused regression coverage added; local test, engine, type, lint, and Vinext checks passed. Exact-head checks pending.

## Change

The public RSS route now checks its request hostname. In production, only the canonical `factsport.com` host receives the Media feed; `predict.factsport.com` and arbitrary hostnames receive 404 with `Cache-Control: no-store`. Local development and the protected staging Worker remain allowed so developers and the staging workflow can verify the feed. The M123 PostgreSQL editorial read, non-development feature-flag fail-closed response, XML escaping, and publication-date validation are unchanged.

`tests/media-rss-read-path.test.cjs` asserts that the route calls the canonical Media host predicate and retains an explicit staging allowance.

## Verification

- `node --test tests/media-rss-read-path.test.cjs`: 3/3 passed after the host guard.
- `npm run test:engine`: 318/318 passed.
- `npm run typecheck`: passed.
- `npm run lint`: exit 0 with existing project warnings.
- `npm run build:vinext`: passed with existing middleware, import optimization, sourcemap, and route-classification warnings.
- Exact-head isolated/native/staging checks are pending.
- Previous code head `972b40970df5c6945d200251c2b24eb2e9a1901d` passed the direct staging RSS smoke (200, `application/rss+xml`, RSS 2.0 root) and full 36-state browser capture; that head predates this host guard.

## Boundary

This prevents the Media RSS feed from being served on the separate Prediction hostname. It does not change DNS, worker routing, database flags, production feed activation, or AdSense configuration. The canonical host and backend readiness remain separate production acceptance requirements.
