# M115 — Finished-match fan-vote social preview

**Date:** 2026-11-30  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation complete; exact-head CI and protected staging pending.

## Objective

Extend the M74-D social preview set with a finished-match fan MOTM poll card while clearly distinguishing an audience vote from an official award.

## Implementation

- Added `getPostgresPublicMotmShareLeader()` to the PostgreSQL community read adapter. It reads the existing public aggregate view and returns a share candidate only when the highest vote count is a unique lead and the name/count are valid.
- Finished-match metadata queries that helper only when the public community PostgreSQL backend is enabled. A tie, no votes, invalid aggregate or database error yields `null`; metadata then uses the existing verified final-result card.
- The new 1200×630 card uses the persisted player name, vote count, team names and league. It says “Fan Vote Leader” and “Fan Poll · Not an Official Award.” It fetches no external imagery.
- Added source assertions for the finished-state gate, unique-leader condition and disclosure. Protected staging requests a renderer sample and checks HTTP content type, PNG signature and dimensions.

## Verification and limits

- Pending: regression suite, TypeScript, native Vinext build, protected staging deployment and exact-head renderer smoke.
- Renderer smoke does not test a live database aggregate, query grants/latency, generated metadata against a public crawler, or visual quality/accessibility.
- Full M74 responsive route review, public crawler review, AdSense/compliance acceptance and production cutover gates remain open.
- No production route, DNS, database, credentials, content or provider configuration changed.

## Rollback

Revert the metadata query, community leader adapter, MOTM renderer, smoke request and regression assertion. No schema migration or stored vote rollback is needed.
