# M120 — Public Live Center AdSense boundary

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Source head:** `ebc6ce2ddb5c0474c2e205513eb3261125031cf7`  
**Status:** Source correction and exact-head Cloudflare checks passed; full Media cutover remains blocked by the M119 gates.

## Finding

The public `/live` page rendered `app/components/LiveMediaClient.tsx`, which still imported and mounted `BettingPromo`. That client component fetched private Prediction affiliate settings and could display a Melbet partner offer if settings were ever made available. The API's private-host gate reduced immediate exposure, but leaving the promo in the public Media component was an unsafe boundary.

## Change

- Removed the `BettingPromo` import and mount from `LiveMediaClient`.
- Added `LiveMediaClient.tsx` to the public route component scan in `tests/adsense-readiness.test.cjs` and `tests/public-monetization-preservation.test.cjs`.
- The promo component itself remains available for private Prediction surfaces; it is no longer part of the public Live Center.

## Verification

- Local `npm run test:engine`: 314/314 passed.
- Local `npm run typecheck`: passed.
- Local `npm run lint`: passed with existing warnings for raw `<img>` elements and React Hook dependencies.
- Local `npm run build:vinext`: passed. Existing middleware, import-optimization, source-map, and route-classification warnings remain.
- Exact-head isolated verification [46854034151](https://github.com/MketyDigital/Factsport/actions/runs/46854034151), native Cloudflare build [46854034023](https://github.com/MketyDigital/Factsport/actions/runs/46854034023), and protected staging/read-only DB preflight with browser/accessibility capture [46854034200](https://github.com/MketyDigital/Factsport/actions/runs/46854034200) passed.

## Boundary and remaining work

This closes one public monetization leak. It does not verify AdSense account/site approval or establish full AdSense eligibility. M119's remaining gates still apply: representative provider data/freshness/cache/load, real Entra editor lifecycle and role separation, public content and asset rights, full route-level keyboard/screen-reader/responsive/performance/crawler acceptance, owner confirmation of publisher/legal/consent status, V2 PITR restore, route isolation, and rollback rehearsal.

No production route, DNS, database, identity, schedule, legacy service, or AdSense setting changed. Current release order remains Media cutover → TV completion/cutover → Prediction completion/cutover, with free-play Prediction unchanged through the first two releases.
