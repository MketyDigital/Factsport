# M116 — Newsroom image loading and reduced motion

**Date:** 2026-12-01  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation complete; exact-head CI and staging evidence pending.

## Objective

Reduce avoidable image-fetch competition on newsroom pages and respect reduced-motion preferences for editorial artwork without delaying the lead image.

## Implementation

- `NewsArtwork` defaults to `loading="lazy"`, `fetchPriority="auto"` and `decoding="async"` for images and team crests.
- The first featured newsroom artwork and article hero explicitly use eager loading and high fetch priority. The existing home headline slider keeps its current first-slide priority.
- News listing card hover scaling/transitions and the article-hero transition now include Tailwind reduced-motion overrides.
- Regression assertions check the defaults, lead-image priority and reduced-motion overrides.

## Verification and limits

- Pending: regression suite, TypeScript, native Vinext build and protected staging on the exact source head.
- No real-browser network waterfall, LCP or Core Web Vitals measurement was made. The change establishes browser hints and CSS preference behavior; it does not prove a score improvement.
- M74 full-page mobile/desktop screenshots, accessibility review, AdSense/compliance acceptance and production release gates remain open.
- No production route, DNS, database, content or provider setting changed.

## Rollback

Revert the `NewsArtwork` loading defaults, explicit hero priority, reduced-motion classes and regression assertion. No data or infrastructure rollback is required.
