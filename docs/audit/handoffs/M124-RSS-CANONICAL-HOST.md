# M124 — RSS canonical Media host isolation

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Source guard and focused regression coverage added; local and exact-head isolated, native-build, and protected-staging checks passed. Media production cutover remains no-go under M119.

## Change

The public RSS route now checks its request hostname. In production, only the canonical `factsport.com` host receives the Media feed; `predict.factsport.com` and arbitrary hostnames receive 404 with `Cache-Control: no-store`. Local development and the protected staging Worker remain allowed so developers and the staging workflow can verify the feed. The M123 PostgreSQL editorial read, non-development feature-flag fail-closed response, XML escaping, and publication-date validation are unchanged.

`tests/media-rss-read-path.test.cjs` asserts that the route calls the canonical Media host predicate and retains an explicit staging allowance.

## Verification

- `node --test tests/media-rss-read-path.test.cjs`: 3/3 passed after the host guard.
- `npm run test:engine`: 318/318 passed.
- `npm run typecheck`: passed.
- `npm run lint`: exit 0 with existing project warnings.
- `npm run build:vinext`: passed with existing middleware, import optimization, sourcemap, and route-classification warnings.
- Exact-head isolated verification [46979527787](https://github.com/MketyDigital/Factsport/actions/runs/46979527787), native Cloudflare build [46979527767](https://github.com/MketyDigital/Factsport/actions/runs/46979527767), and protected staging [46979527895](https://github.com/MketyDigital/Factsport/actions/runs/46979527895) passed on `838b46ec12634617193b8897e2fb4af9aaaec62a`.
- Protected staging passed its read-only database preflight and RSS route check: `/feed.xml` returned HTTP 200, `application/rss+xml`, and an RSS 2.0 root. The browser audit captured 36 page/viewport states with zero serious axe findings. Artifact: [staging screenshots and findings](https://github.com/MketyDigital/Factsport/actions/runs/46979527895/artifacts/15658888083).
- Latest combined GitHub status still reports the separate `Vercel` context as failing. The Cloudflare checks above passed; Vercel ownership/branch-protection relevance remains unresolved.
- Previous code head `972b40970df5c6945d200251c2b24eb2e9a1901d` passed the direct staging RSS smoke (200, `application/rss+xml`, RSS 2.0 root) and full 36-state browser capture; that head predates this host guard.

## Boundary

This prevents the Media RSS feed from being served on the separate Prediction hostname. It does not change DNS, worker routing, database flags, production feed activation, or AdSense configuration. The canonical host and backend readiness remain separate production acceptance requirements.

The latest successful source and staging checks do not close the broader Media gates in `docs/audit/handoffs/M119-MEDIA-AUDIT-AND-CUTOVER-READINESS.md`; no production change or cutover occurred.
