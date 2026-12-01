# M116 — Newsroom image loading and reduced motion

**Date:** 2026-12-01  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and exact-head CI/staging passed; measured browser performance remains open.

## Objective

Reduce avoidable image-fetch competition on newsroom pages and respect reduced-motion preferences for editorial artwork without delaying the lead image.

## Implementation

- `NewsArtwork` defaults to `loading="lazy"`, `fetchPriority="auto"` and `decoding="async"` for images and team crests.
- The first featured newsroom artwork and article hero explicitly use eager loading and high fetch priority. The existing home headline slider keeps its current first-slide priority.
- News listing card hover scaling/transitions and the article-hero transition now include Tailwind reduced-motion overrides.
- Regression assertions check the defaults, lead-image priority and reduced-motion overrides.

## Verification and limits

- Local regression suite passed: 312 tests; `git diff --check` passed.
- Exact source head `0ff25344d310ec431ff6fe153bd6aadbc9e36dae` passed isolated verification [46607485182](https://github.com/MketyDigital/Factsport/actions/runs/46607485182), native Cloudflare/Vinext build [46607484771](https://github.com/MketyDigital/Factsport/actions/runs/46607484771), and protected staging [46607484831](https://github.com/MketyDigital/Factsport/actions/runs/46607484831). Protected staging also rendered the PostgreSQL-backed newsroom route and existing search/share checks.
- No real-browser network waterfall, LCP or Core Web Vitals measurement was made. The change establishes browser hints and CSS preference behavior; it does not prove a score improvement.
- M74 full-page mobile/desktop screenshots, accessibility review, AdSense/compliance acceptance and production release gates remain open.
- No production route, DNS, database, content or provider setting changed.

## Rollback

Revert the `NewsArtwork` loading defaults, explicit hero priority, reduced-motion classes and regression assertion. No data or infrastructure rollback is required.
