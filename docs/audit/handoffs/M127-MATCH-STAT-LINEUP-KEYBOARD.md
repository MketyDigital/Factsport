# M127 — Match Stats and Starting XI keyboard access

**Date:** 2026-12-03  
**Branch:** `refactor/factsport-v2`  
**Status:** Local implementation and checks passed; exact-head Cloudflare verification and staging are pending.

## Change

- Converted the nested Match Stats / Starting XI controls into a labelled tablist with tab roles, selected state, roving tab index, unique panel relationships and a focusable labelled panel.
- Added Left/Right arrow wrapping and Home/End focus management.
- Made the lineup panel's entrance animation run only when reduced motion is not requested.
- Extended the protected staging browser audit to exercise End, ArrowRight, ArrowLeft and Home on the match page at mobile and desktop widths and fail if focus/selection diverge.

## Local verification

- Full engine suite: 324/324 passed.
- TypeScript passed.
- Lint exited 0 with existing project warnings.
- Vinext production build passed with existing middleware/import/sourcemap/route-classification warnings.
- `git diff --check` passed.
- Exact-head isolated/native/staging checks are pending.

## Boundary

This closes the nested tab semantics and automated keyboard-path gap for these controls. It does not replace manual screen-reader testing or close provider freshness, rights, full-route visual acceptance, measured performance, crawler, AdSense/legal/consent, V2 recovery, route rollback, or Media cutover gates. No production system changed. Vercel is outside the Factsport deployment system and is not a release gate.
