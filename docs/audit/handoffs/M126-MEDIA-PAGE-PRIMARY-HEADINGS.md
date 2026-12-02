# M126 — Primary headings on core Media pages

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Local implementation and checks passed; exact-head verification and staging are pending.

## Finding and change

M125's browser artifact reported `heading: null` for the Media homepage and match-detail page at every viewport. Axe did not report this as a serious violation, so the visual audit metadata exposed a missing page landmark that the accessibility rule set did not catch.

- Added a descriptive primary `<h1>` to the Media homepage and a match-specific `<h1>` to the match center, including the existing embedded scoreboard path. Both use the existing screen-reader-only utility and do not change the visual layout.
- Strengthened the staging visual audit to fail when `/` or `/match/:id` lacks a primary heading.
- Added regression tests for both headings and the staging assertion.

## Local verification

- Focused Media tests passed.
- Full engine suite: 322/322 passed.
- TypeScript passed.
- Lint exited 0 with existing project warnings.
- Vinext production build passed with existing warnings.
- `git diff --check` passed.
- Exact-head isolated/native/staging acceptance is pending.

## Boundary

This improves page landmarks and makes future staging audits catch the same regression. It does not close the full manual screen-reader review, mobile interaction, provider freshness, rights, performance/Core Web Vitals, crawler, AdSense/legal/consent, recovery, or production cutover gates. No production route or settings changed.
