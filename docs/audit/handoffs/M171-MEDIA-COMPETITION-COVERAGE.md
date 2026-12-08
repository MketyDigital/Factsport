# M171 — Media competition coverage and standings routes

**Date:** 2026-12-08  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation complete; exact-head CI and consolidated staging review pending.

## Changes

- Added one public competition catalog with all 26 names accepted by the ESPN soccer reconciliation source. The tournament hub, competition detail route, competition matches API, live directory and knockout presentation now share that catalog.
- Competition metadata identifies league versus knockout-stage formats. Match routing retains exact provider competition names; no fabricated fixtures or standings were added.
- Limited table availability badges and standings links to the five competitions with supported standings codes: Premier League (`PL`), La Liga (`PD`), Bundesliga (`BL1`), Serie A (`SA`) and Ligue 1 (`FL1`). Tournament pages for other competitions state that a validated table is unavailable and continue to show fixture/result coverage.
- Repaired the homepage Champions League mini-coverage card so it links to the tournament page instead of an unsupported standings route. Other catalog competitions without tables also link to their own competition page; unknown names link to the directory.
- The standings page still defaults to Premier League when the `league` query parameter is absent. A supplied unsupported or ambiguous parameter now gets a 404 response and noindex metadata, instead of showing Premier League rows under another league's name.
- Added regression checks for catalog parity, route adoption, standings-code coverage and unsupported route handling.

## Verification and limits

- Exact-head CI is pending on the consolidated source commit.
- The catalog proves route-name parity with the ESPN reconciliation source; it does not prove every competition has current fixtures, provider freshness, a standings feed, live coverage or complete knockout brackets.
- No staging deployment, database migration, scheduler change or Cloudflare account operation is included. This source milestone does not close the M74 visual/accessibility/browser acceptance or the M119 cutover gates.
