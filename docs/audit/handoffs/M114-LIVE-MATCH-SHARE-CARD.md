# M114 — Live-match social preview card

**Date:** 2026-11-30  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and exact-head CI/staging checks passed; public crawler and full Media release acceptance remain open.

## Objective

Close the M74-D gap where live match pages shared the generic upcoming-match `versus` card. Match pages already derive a live state from the canonical match status, so the live social preview can use that state and the available database snapshot without inventing match facts.

## Implementation

- `app/match/[id]/page.tsx` selects `type: 'live'` for matches whose status is in the existing `LIVE_STATUSES` set and passes the existing team names, league and score values.
- `app/api/og/route.tsx` renders a separate branded 1200×630 card. It uses no remote logos or images. Team and league text use the existing normalization and bounds.
- Each score is rendered only when it is a nonnegative safe integer. Unknown or invalid values remain an en dash; no 0–0 score is inferred.
- `.github/workflows/v2-app-staging.yml` requests a live card with one missing score and checks HTTP content type, PNG signature and 1200×630 dimensions.
- `tests/media-visual-system.test.cjs` adds source assertions for live selection and preservation of missing scores.

## Verification and limits

- Exact source head `9f0846fb52425079cff6ab2f9bcacc4bd0e8ef6a` passed isolated verification [46409952330](https://github.com/MketyDigital/Factsport/actions/runs/46409952330), native Cloudflare/Vinext build [46409952350](https://github.com/MketyDigital/Factsport/actions/runs/46409952350), and protected staging [46409952451](https://github.com/MketyDigital/Factsport/actions/runs/46409952451).
- The staging log confirms the card rendered a 1200×630 PNG for a payload with one unknown score. The existing staging checks also passed the DB preflight, Entra protocol-boundary, home/matches/news/search, match-share, and Media/Prediction isolation assertions.
- The staging smoke proves renderer output and dimensions only. It does not prove card visual quality, accessibility, public social crawler delivery, cache behavior, or the live accuracy of database snapshots.
- M74 all-route responsive visual acceptance, public crawler validation, full AdSense/compliance review, data/provider parity, backup/restore, rollback, and explicit production cutover gates remain open.
- No production route, DNS, database, credential, provider or ad configuration changed.

## Rollback

Revert the live selection branch, renderer block, smoke request and regression assertion. No database migration or content rollback is needed.
