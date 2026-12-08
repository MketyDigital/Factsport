# M170 — Media runtime Worker and D1 boundary audit

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source/config audit and regression coverage complete; exact-head source CI passed; live account inventory remains separate.

## Scope and finding

Scanned active `app/`, `lib/`, and `workers/` runtime source plus root Wrangler JSONC/TOML configurations for direct calls to:

- `live-api.factsport.com`
- `chat-api.factsport.com`
- `fse.mkpoikankes.workers.dev`
- D1 binding/client patterns (`D1Database`, `env.DB`, `d1_databases`, and `.prepare(...)`)

No matches were found in the inspected active source/config paths. The current fast-live frontend uses the same-origin V2 WebSocket/Durable Object path and canonical PostgreSQL score snapshot; public chat and MOTM use same-origin PostgreSQL-backed routes. Historical Worker source remains under `docs/audit/legacy-source/` and is excluded from runtime bundles.

Added two repository-wide regression tests over the active runtime/config paths to prevent those endpoints or D1 calls from reappearing silently.

## Limits

This does not inspect historical Git objects, live Cloudflare account scripts, deployed routes/bindings, external cron configuration, or a deployed D1 database. It is not a Cloudflare account cleanup or cutover attestation. Those checks belong to the consolidated Media release review.

## Verification

- `git diff --check`: passed.
- `npm run test:engine`: 422 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed, with the existing Vinext import-optimization, sourcemap, middleware and route-classification warnings.
- The combined M170/M171 source commit `d611032c1ad7e8aff64f7fe3436d0ac1a5884602` passed exact-head isolated verification `48027878363` and native Vinext build `48027878366`.

No staging or production resource was changed.
