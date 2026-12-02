# M121 — Match-detail tab accessibility

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Status:** Source implementation, local checks, and protected staging browser/accessibility capture passed; full Media release acceptance remains open.

## Change

`app/components/MatchMobileHub.tsx` presents Chat, Stats & XI, and the live Table selector as an accessible tab interface. Tabs expose `role=tablist`, `role=tab`, `aria-selected`, `aria-controls`, roving tab focus, and a labelled `tabpanel`. Left/Right arrows wrap across available tabs; Home and End move to the first and last tab. Focus follows the keyboard selection.

The Table tab remains absent when the match is finished or beyond the existing four-hour post-match cutoff. If it becomes unavailable while selected, the rendered panel immediately falls back to Stats while the existing effect synchronizes state. Match status falls back to the server-provided match status until the live reader provides a status. Chat remains controlled by `chatEnabled`.

`tests/match-media-access.test.cjs` now asserts the tab semantics, keyboard keys, and finished-match table gate.

## Verification

- `node --test tests/match-media-access.test.cjs`: 5/5 passed.
- `npm run test:engine`: 315/315 passed.
- `npm run typecheck`: passed.
- `npm run lint`: exit 0; existing React Hook dependency and raw `<img>` warnings remain.
- `npm run build:vinext`: passed. Existing middleware convention, lucide import optimization, sourcemap, and route-classification warnings remain.
- `git diff --check`: passed.
- Build output and generated `next-env.d.ts` changes were removed/restored after checks.
- Exact product tree `92089ef1f26f88ed8e9335d33dc4c922420ab04d` passed isolated verification [46974648673](https://github.com/MketyDigital/Factsport/actions/runs/46974648673), native Cloudflare build [46974648829](https://github.com/MketyDigital/Factsport/actions/runs/46974648829), and protected staging [46974648688](https://github.com/MketyDigital/Factsport/actions/runs/46974648688). Staging completed 36 page/viewport captures with zero serious axe findings. The workflow verified DB preflight, `/matches`, match detail, pagination, Media/Prediction isolation, and 1200×630 article/result/live/MOTM/lineup cards.

## Acceptance still required

The staging audit proves the route and viewport capture completed with no serious automated axe findings; it does not prove arrow-key operation, focus retention after a tab disappears, screen-reader announcement quality, or live status transitions. Continue targeted keyboard-only and screen-reader review of the match-detail tab journey. The capture also had limited fixture coverage, so it does not validate broad provider data correctness/freshness.

This is a focused M74-E increment. The complete Media readiness gates in M119 remain open: representative sports provider coverage/freshness and cache/load measurement; real Entra editor identity and role journey; content and asset rights/takedown review; public browser/crawler/performance acceptance; owner-confirmed AdSense, legal and consent state; isolated V2 PITR restore; route separation and rollback rehearsal; and Vercel check disposition. Keep production Media cutover blocked pending these gates and a written go/no-go. No deployment, database, route, credential, ad, schedule, or external publishing configuration changed.
