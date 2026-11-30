# M107 — Media-first AdSense boundary and delivery order

**Date:** 2026-11-30  
**Branch:** `refactor/factsport-v2`  
**Status:** Source correction made; acceptance and cutover remain open.

## Owner direction

Deliver one workstream at a time: complete Media parity, frontend modernization and AdSense readiness, then cut over Media; finish and deploy TV next; continue Prediction afterward. Keep the current free-play Prediction service and its dedicated hostname intact during the Media release.

## Change made

`/matches` passed `showAds={!isPredictionHost}` into `MatchesClientView`. This inverted the intended product boundary: the public Media host showed `AdsterraStandardBanner`, which advertises a 1xBet welcome bonus and affiliate link, while the private Prediction hostname suppressed it. Removed the betting-affiliate banner from the public matches browser and its component import/conditional placements. The article's fixture shortcut was labeled “Predict” even though it linked to `/match/{id}`; it now says “Match Centre.” Updated the shared PWA manifest description to describe Media coverage without “Predict & Win” copy. The legacy banner component remains available for private-only surfaces; the Prediction leaderboard route is guarded by its private-host layout, and the member dashboard is a private account surface.

## Scope and remaining acceptance

- These source changes correct three confirmed public Media copy/promotion leaks. They do not claim every public route, feed, metadata field or social publication has passed the complete AdSense content inventory review.
- It does not load Google AdSense code or represent that the account/site is approved. Current account “Ready” status, policy review, live `ads.txt`, legal disclosures and required consent remain owner/runtime checks.
- Legacy Prediction, VIP, payment, prize and account behavior is unchanged. The existing free Prediction production host and its routing are untouched.
- Media parity, editorial publish/rollback browser journey, rights/provenance, mobile/desktop visual review, accessibility, performance, robots/sitemap and data freshness, provider/runtime checks, isolated restore and route rollback remain open.
- No tests, build, staging deployment, production route, DNS, database, credential or schedule were changed for this checkpoint.

## Next

Continue auditing public Media pages and shared components for betting/Prediction leakage, complete the remaining public route and legacy capability acceptance, then run the documented exact-head verification and protected staging journey before preparing the scoped Media cutover decision.
