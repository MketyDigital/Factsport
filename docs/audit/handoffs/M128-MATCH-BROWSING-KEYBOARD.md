# M128 — Match browsing keyboard access and M127 wrap repair

**Date:** 2026-12-03  
**Branch:** `refactor/factsport-v2`  
**Status:** Source implemented; local checks pass; exact-head Cloudflare acceptance pending.

## Scope

- Corrected the nested Match Stats / Starting XI tab cycle after exact-head M127 staging found that ArrowRight from Starting XI failed to wrap to Match Stats.
- Converted the league and team Fixtures / Results switches in `MatchesClientView` to accessible tablists with selection state, labelled tabpanels, roving tab stops, visible focus and Left/Right/Up/Down/Home/End navigation.
- Extended the protected browser audit to open `/matches?team=Arsenal` and exercise End, ArrowRight, ArrowLeft and Home at 375px and 1440px.
- Kept the team-filter query parameterized. A `text[]` cast did not resolve the repeated staging HTTP 500, so the precise throwing call remains unconfirmed. The optional historical team-form lookup now fails soft, preserving the primary fixture/result list if that supplementary query is unavailable.

## Verification and remaining boundary

- Focused and full local regression tests, TypeScript, lint, and native Vinext build must pass on this exact source head.
- Cloudflare isolated verification, native build and protected staging must pass; staging must show all keyboard actions selecting and focusing the expected tab at both viewport widths.
- M127 exact-head staging failure: workflow `47004925871` deployed successfully, then failed the 375px Match Stats / Starting XI ArrowRight wrap assertion. The correction is captured in this milestone; the earlier failure is not waived.
- M128 exact-head staging runs `47005967893` and `47007010410` deployed the Worker, then stopped at `/matches?team=Arsenal` with HTTP 500 before the browser audit reached either tab keyboard path. The `text[]` cast was tried and did not resolve it. The latest change isolates the optional historical form lookup from the primary match-list response; this is unverified until a fresh protected staging run passes the route and keyboard assertions.
- Exact-head run `47007990822` still returned HTTP 500 for the team-filtered page after the form lookup was made optional. Added a staging-only read-only probe to reproduce the team-filtered match-window query and optional form query separately; it reports only row counts and sanitized failure phase/state, never match rows. The next exact-head run will distinguish a database query failure from page rendering before the keyboard audit.
- Exact-head run `47363676148` deployed the probe successfully and identified the failure phase as `team_matches_window_query`; match-detail and general match-list preflights passed. This rules out the optional form lookup and page rendering as the source of that 500. Exact head `148fd2e85b42336cf0cadebf5574a2d197cbefde` replaced the array binding with individually bound predicates. Staging returned 10 matches, passed the query/form probes, and passed team-filter keyboard checks at 375px and 1440px. The visual audit found team date-header contrast and clear-filter link-name violations. M130 fixed both; its first retry hit a client-hydration race at 375px. M131 waits up to five seconds for the named team tablist. Exact head `59dd23944ea041f3faeb969e0516720c2090a349` then passed isolated verification, native Cloudflare build and protected staging `47368028368`: 40 page/viewport captures, zero serious axe findings, and team-filter plus match-detail keyboard checks passed at 375px and 1440px. The team query returned 10 matches and no form entries. This does not close other M119 production gates. See `docs/audit/ROADMAP.md`.
- This closes only the audited keyboard interaction paths. Manual screen-reader review, broader responsive/contrast/CWV/crawler acceptance, provider freshness/competition coverage, content and asset rights, owner-confirmed AdSense/legal/consent status, V2 database restore, and route separation/rollback remain open.
- Vercel is outside Factsport and is not a deployment or release gate. Cloudflare Workers is the deployment system.
- No production route, Worker, database, identity, ad configuration, credential or schedule changed.
