# M143 — Homepage news carousel and highlights accessibility

**Date:** 2026-12-08
**Branch:** `refactor/factsport-v2`
**Status:** source change verified locally; the consolidated Media staging gate remains closed.

## Change

- The top-story carousel clamps its active slide to the available headlines when the feed shrinks. It avoids running a timer when only one headline is available and uses the clamped slide immediately, preventing a blank frame while state updates.
- Highlight cards now identify their section, disclose external links that open a new tab, and mark decorative crests as hidden from assistive technology.
- Hover movement and zoom effects on highlights and latest-news thumbnails only run when the visitor has not requested reduced motion.

## Verification

- `npm run test:engine`: 391 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed with existing optimizer, sourcemap, middleware and client chunk warnings.
- `git diff --check`: passed.

## Release boundary

This is a homepage accessibility and live-feed resilience increment. It does not close M74 page-wide responsive, keyboard, screen-reader, performance, rights, provider-freshness or AdSense acceptance. The owner-directed one-window staging gate remains in effect while Media source work continues. No database, scheduler, deployment or production routing changes are included.
