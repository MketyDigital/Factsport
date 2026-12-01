# M117 — Homepage news rotators and reduced motion

**Date:** 2026-12-01  
**Branch:** `refactor/factsport-v2`  
**Status:** source implementation and exact-head CI/staging passed; browser accessibility review remains open.

## Objective

Keep the homepage editorial ticker and top-story carousel animated for visitors who allow motion, while stopping automatic movement and slide transitions when the visitor requests reduced motion.

## Implementation

- `NewsTicker` observes `prefers-reduced-motion`, suspends its five-second automatic rotation when enabled, and clears any pending slide timer when the preference changes or the component unmounts.
- Ticker slide transitions are disabled by CSS for reduced-motion visitors, including when the preference changes during a transition. The breaking-story pulse also stops.
- `HeadlinesSlider` already suspended automatic rotation for the same preference; slide/text transitions and carousel-control transitions now become static for manual navigation as well.
- Added regression assertions for the motion preference gates, interval cleanup, and CSS/Tailwind reduced-motion rules.

## Verification and limits

- Local regression suite passed: 313 tests; `git diff --check` passed.
- Exact source head `fc3c2ed5688e113149a51bdaaf48b7b8d1634389` passed isolated verification [46654161823](https://github.com/MketyDigital/Factsport/actions/runs/46654161823), native Cloudflare/Vinext build [46654161830](https://github.com/MketyDigital/Factsport/actions/runs/46654161830), and protected staging [46654161763](https://github.com/MketyDigital/Factsport/actions/runs/46654161763).
- No browser test toggled the operating-system preference while the page was open. Keyboard and screen-reader acceptance remains separate.
- Full M74 screenshot review, accessibility, Core Web Vitals, rights review, and production-release gates remain open.
- No production routes or data changed.

## Rollback

Revert the reduced-motion state/effects, CSS/Tailwind overrides, and regression assertions. No database or infrastructure rollback is needed.
