Warning: truncated output (original token count: 12983)
Total output lines: 367

Warning: truncated output (original token count: 12509)
Total output lines: 364

Warning: truncated output (original token count: 13690)
Total output lines: 376

# Factsport modernization — master roadmap
Status: V2 refactor active; full clean-start database migration chain applied to factsport_v2 on 2026-11-18; broader Media/Prediction acceptance and production remain open | Repository: MketyDigital/Factsport | Branch: refactor/factsport-v2
Updated: 2026-12-02

## Current release order and status — 2026-12-02

- Current owner-directed sequence is **Media completion and cutover → Factsport TV completion and cutover → Prediction completion and cutover**. This supersedes the concurrent workstream direction in M93 and the older ordering in M78. TV implementation may continue on the branch after Media is accepted, but its production release follows Media; Prediction remains on its existing host and behavior through both earlier releases.
- The current free-play Prediction service and `predict.factsport.com` must remain operational and unchanged during Media and TV releases. Do not add Prediction UI/API or monetization to the public Media surface. Prediction work resumes after TV cutover.
- Current upstream baseline was `b3dcec23150bd0b552e0e2b91c4704496c676dde` (documentation-only, 2026-12-01), whose code parent was `d7e5faafb993dc75b129553f50f1024c1233b545`. Local source commit `1ecf9e6b5401ea731231205e5eefba2bd5d29703` adds ESLint configuration and safe JSX quote escaping; local clean install, engine tests, typecheck, lint, and native Cloudflare build pass. Remote verification of this new source commit is pending push.
- M118 is the latest staging acceptance checkpoint: 38 route/viewport states, zero serious axe findings, and inspected 320px/1440px `/matches` captures without horizontal overflow. Staging exposed only one fixture, so competition coverage and provider freshness are still unaccepted.
- **Media is not cutover-ready.** Remaining release evidence includes representative provider data and freshness/cache/load behavior; real Entra callback and exact issuer/subject identity plus distinct author/reviewer/publisher acceptance; rights and public-content review; page-level keyboard/screen-reader/responsive/performance and crawler metadata checks; owner-confirmed AdSense status/policy/legal/consent; V2 database PITR restore; route separation and rollback rehearsal; and resolution of the unrelated failing Vercel status context. Passing build/staging checks do not substitute for these gates.
- M78 and M93 remain historical decision records. M107 already records the sequential order; this checkpoint makes the latest owner direction authoritative across the roadmap and release plan. See `docs/audit/handoffs/M119-MEDIA-AUDIT-AND-CUTOVER-READINESS.md`.

## Governing decisions
- Preserve original repository and commit history throughout the modernization; repository remains PUBLIC until release and production reactivation. Do not put confidential audit outputs, user data, credentials or Supabase exports in this repo.
- Production is paused. Never deploy or trigger production-writing workflows without approval.
- Football media, live scores, news, fixtures, highlights and match center FIRST; prediction games and VIP SECOND.
- Use **vinext** as the target Cloudflare Workers deployment toolchain. Do not use OpenNext. Run `vinext check` on an upgraded compatible project, then `vinext init` in the isolated branch only after dependency checks; preserve Next.js as verification baseline until parity tests pass.
- Preserve both ESPN and football-data.org pathways, matching/arbitration behavior, match updates, editorial tools, games, prediction settlement and all other existing behaviors unless a change is explicitly approved.
- Replace Supabase methodically with Mkety Core PostgreSQL (authoritative) and Cloudflare supporting services; only use D1 where measured useful. Authentication migration requires its own tested plan.
- GitHub Actions hosted runner allowance and shared Mkety development runners are separate concerns; production is on Cloudflare.
- AdSense readiness means genuine policy-compliant content, navigation and monetization, not disguising prize or wagering mechanics.


## Clean-data reset decision (2026-10-30)
- **Fresh operational data, full system retained:** do not import old matches/events/scores, predictions, rankings, accumulated points, generated stats or operational logs. Recreate their database structures and re-enable all the systems that generate them so new data starts from zero.
- Recreate schema, constraints, functions, triggers, permissions, engines, providers, cron jobs, news tooling and integrations. Bootstrap new fixtures from ESPN/football-data.org safely; no mass social blast.
- Independently decide retention/migration of accounts, paid VIP entitlements, authored news/media and legal obligations; do not accidentally delete or invalidate them. Never delete old Supabase data during audit.
- See `docs/audit/DB-002-clean-reset-policy.md` for class-by-class rules, risks and acceptance gate.

## Evidence labels
- VERIFIED SOURCE: read implementation and record file paths, function names and behavioral evidence.
- INVENTORIED: path exists but implementation not fully reviewed.
- DB VERIFIED: confirmed by Supabase SQL metadata, redacted.
- RUNTIME VERIFIED: reproduced in tests or local preview.
- OPEN: not yet inspected or resolved.

## Milestones and gates
### M0 — baseline, scope, protections
- [x] Create `refactor/factsport-v2` from current main.
- [x] Enumerate tracked tree; initial inventory 162 files; 28 page.tsx, 26 route.ts(x), 5 scripts, 4 workflows (snapshot 2026-10-30).
- [ ] Record immutable baseline commit and verify branch HEAD; configure main protections with maintainer consent.
- [ ] Inventory complete feature surface and dependencies, file by file.
- [ ] Review current schedules: avoid costly/writing jobs running on untrusted code branches.
Gate: feature baseline accepted; no production writes.

### M1 — page / UI / content mapping
- [ ] Inspect 28 page routes, layout/providers, components, navigation, homepage, footer, news, highlights, match center and mobile UI.
- [ ] Record primary user journeys, empty/error/loading states, accessibility/SEO and AdSense eligibility.
Gate: full route-to-feature matrix, editorial-first information architecture.

### M2 — APIs / sports engines / schedules
- [ ] Inspect all 26 API routes, middleware, five scripts and four workflows.
- [ ] Trace football-data.org sync, ESPN fetch/live, ID matchmaker, dual-source arbitration, event/status reconciliation, deduplication, standings, logos and highlights.
- [ ] Trace AI/social/editorial automation and all external dependencies.
- [ ] Document rate limits, failure modes, ownership, retry and fallback, credential scope.
Gate: sequence diagrams, API/cron dependency map and provider fixture corpus.

### M3 — Supabase database and auth inventory
- [ ] Obtain read-only SQL metadata: public tables/columns, constraints/indexes, RLS/policies, public functions, triggers, cron jobs, extension names, approximate counts, storage bucket metadata and auth configuration indicators; never copy private user rows or secrets into PUBLIC repo.
- [ ] Trace each code DB call to table/function and which role can execute it.
- [ ] Plan schema migration, identity/session migration, dual reads or cutover, data verification, rollback.
Gate: signed-off data contract and zero-loss migration approach.

### M4 — executable regression baseline
- [ ] Unit tests: provider normalization, alias resolution, match statuses, timezones, provider disagreements, dedupe.
- [ ] Integration tests: fixtures/results, leaderboards, prediction limit, 3/10-point rules, VIP checklist, campaign bonus, settlement idempotency and monthly resets.
- [ ] E2E: public editorial flows, admin security, logged-in user journeys.
Gate: old baseline behavior reproducible.

### M5 — framework/toolchain modernization
- [ ] Upgrade Next.js/React/TS/Tailwind/lint/test dependencies in small groups; remove deprecated scripts.
- [ ] Run typecheck, build, tests and browser parity after each batch.
- [ ] Capture framework/runtime compatibility exceptions.
Gate: Next.js baseline checks passing.

### M6 — vinext and Cloudflare
- [ ] Run official vinext compatibility check, resolve findings.
- [ ] Run vinext alongside Next.js temporarily; compare routes, RSC, server actions, middleware, cache, image, fonts and cron behavior.
- [ ] Configure Cloudflare Workers, secrets, binding types, preview environments, observability, queue/cron and rollbacks.
Gate: Cloudflare staging parity and performance verified.

### M7 — database/auth/storage migration
- [ ] Migrate to Mkety Core PostgreSQL with isolated Factsport roles/schema, pooled connectivity/Hyperdrive tests.
- [ ] Decide on D1/KV/R2/Durable Objects only for justified use cases.
- [ ] Migrate auth, assets, SQL functions and triggers, RLS replacement, event jobs and audit logs.
- [ ] Validate counts, checksums, access controls, staged cutover and rollback.
Gate: no data loss, auth and settlement parity.

### M8 — media-first redesign
- [ ] Editorial landing page, live coverage, league/team/match pages, original content workflows, search, schema metadata, sitemap and performance.
- [ ] Ensure news/match data provenance, content licensing and affiliate/ad disclosures.
- [x] **M74 visual foundation — SOURCE COMMITTED, NOT RELEASE VERIFIED:** reuse existing match/pitch/timeline/OG UI; add lightweight shared CSS 2.5D elevation, accessible statistics cards that preserve missing data, higher-quality homepage hero/fixture cards, visual standings rank/points/form, and branded standings Open Graph preview using the existing generator. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- [ ] **M74-A match center:** enhance scoreboard hero/competition and match status presentation, 2D pitch po…7983 tokens truncated…ATION.md`.


## M110 — Match browser uses the canonical V2 live reader (2026-11-30)

- Removed the last known direct `live-api.factsport.com` polling call from the V2 public match browser. It now uses the same-origin canonical match endpoint through the shared deduplicating fetcher, with stale DB fallback protection.
- Preserved the 8-second refresh cadence and current UI state handling. The V2 fast-live feature flag remains explicit; if disabled or unavailable, the page retains its initial snapshot instead of falling back to the legacy cross-origin Worker.
- Exact binding/flag agreement, live fixture accuracy, CDN cache behavior, request load and browser runtime remain unverified. No legacy Worker, D1, DB, DNS or production deployment was changed.
- Exact head `f0908a47fa5bfe8b0d1085d45d299295b52b1632` passed regression/TypeScript, native Worker build and protected staging deploy/deny-by-default runs `46387194290`, `46387194429`, and `46387194454`. Real live-match browser freshness, CDN cache/load behavior and all-pages visual review remain open. Source details are recorded in `docs/audit/handoffs/M110-MATCH-BROWSER-CANONICAL-LIVE-READ.md`.


## M111 — Match-center share control (2026-11-30)

- Added a reusable, accessible share action to match details, using their canonical URL and existing result/lineup/versus Open Graph preview. Hardened the same action used by news articles with a clipboard fallback and status feedback.
- Existing M83 image generation remains the social preview mechanism; this adds the missing in-product match sharing affordance without fabricating match imagery or changing provider data.
- Exact source head `f785e62c14647285af5416b7150bb0be40a84db8` passed isolated verification `46396366504`, native Worker build `46396366443` and protected staging deploy/deny-by-default `46396366553`. Real mobile/desktop share, screen-reader, crawler and screenshot review remain pending. Source handoff: `docs/audit/handoffs/M111-MATCH-CENTRE-SHARE-UX.md`.


## M112 — Public newsroom search (2026-11-30)

- Implemented a public GET search flow over published newsroom items, with bounded pagination and no autocomplete request load. Added a visible Search item in Media navigation.
- The server-only adapter searches the published PostgreSQL editorial view for title, summary, category and tags; it does not query drafts, private records or the legacy DB in production. Search results are noindex and outside the ad inventory.
- Exact head `a546f0be2f1be8ad6639931ddbe934fe1d5780ee` passed isolated verification `46397217208`, native Worker build `46397217156`, and protected staging deploy/deny-by-default `46397217247`. Follow-up head `9a09df4806011cb51199bfd200077faeecabd0e1` returned a rendered result page for `/search?q=football` in protected staging (`46398889171`). No search index was added. Query relevance/latency measurement and browser/accessibility acceptance remain open.
- Source handoff: `docs/audit/handoffs/M112-PUBLIC-NEWS-SEARCH.md`.


## M113 — Protected staging checks for search and match sharing (2026-11-30)

- Extended the protected Cloudflare staging workflow to request `/search` and verify the search form, and to assert that the match-detail page renders the share action.
- Exact head `868e69fd684c672bf5c176f595fa2cc35ffa12df` passed isolated verification `46398059901` and protected staging `46398059849`; staging logs confirm the `/search` form and match-share assertions passed. Follow-up exact head `9a09df4806011cb51199bfd200077faeecabd0e1` passed the protected `/search?q=football` query assertion (`46398889171`). Relevance, query performance and browser share behavior remain open.
- These are route-render smoke checks only. Search query correctness/performance, mobile share/clipboard behavior, screenshot review and social-crawler metadata remain separate acceptance work. No production route, DNS, data, provider or ad configuration changed. Handoff: `docs/audit/handoffs/M113-MEDIA-ROUTE-ACCEPTANCE-SMOKE.md`.


## M114 — Live-match social preview card (2026-11-30)

- Added a dedicated live-match Open Graph/Twitter image using only the match's supplied team names, league and integer scores. Unknown scores render as dashes; the template does not infer a score or fetch remote crests.
- Match metadata now selects the live template when the existing canonical match status is live. Final-result, full-lineup, standings, article and generic upcoming-match templates remain separate.
- Extended protected staging smoke to request a live card with one missing score and verify the response is a 1200×630 PNG. This confirms renderer output and dimensions, not visual design quality or public crawler delivery.
- Exact code head `9f0846fb52425079cff6ab2f9bcacc4bd0e8ef6a` passed isolated verification `46409952330`, native Cloudflare/Vinext build `46409952350`, and protected staging `46409952451`; protected staging confirmed a 1200×630 live card with an unknown score. Source handoff: `docs/audit/handoffs/M114-LIVE-MATCH-SHARE-CARD.md`.
- Mobile screenshots, accessibility, public OG crawler compatibility, full M74 coverage and release gates remain open. No production route, DNS, database or provider settings changed.


## M115 — Finished-match fan-vote social preview (2026-11-30)

- Added a finished-match share-card candidate sourced from the public PostgreSQL MOTM totals. It is emitted only when the community read model is enabled and one player has a unique top vote count; ties, empty results or DB errors use the existing result card instead.
- The card is explicitly labeled as a fan poll and not an official award. The match page metadata uses the same disclosure and vote count. No player image or external asset is fetched.
- Added a protected staging renderer smoke for its 1200×630 PNG output and regression assertions for the finished-state gate, tie behavior and disclosure. Exact source head `dbbebe50de934668bfbdaa5e53060d857ddc0455` passed isolated verification `46442982156`, native Cloudflare/Vinext build `46442982033`, and protected staging `46442982041`. The first staging attempt had a `/matches` 404 before the new card smoke; rerunning the failed job without code changes passed `/matches`, search, live/fan-vote card renders, match-detail share and Media/Prediction isolation. Handoff: `docs/audit/handoffs/M115-FAN-VOTE-SHARE-CARD.md`.
- This adds one M74-D source integration only; runtime database role/query behavior, public crawler rendering and all M74 responsive/accessibility acceptance remain release work. No production configuration changed.


## M116 — Newsroom image loading and reduced motion (2026-12-01)

- Set newsroom artwork to lazy loading, automatic fetch priority and async decoding by default so cards and below-fold imagery do not eagerly compete with page content.
- The featured newsroom story and article hero explicitly request eager/high-priority loading. Existing homepage headline-slider priority behavior remains unchanged.
- Added reduced-motion transition/transform overrides to newsroom image hover effects and source regression coverage. This improves loading priority and preference handling; it is not a measured Core Web Vitals result.
- Local engine suite passed 312/312. Exact source head `0ff25344d310ec431ff6fe153bd6aadbc9e36dae` passed isolated verification `46607485182`, native Cloudflare/Vinext build `46607484771`, and protected staging `46607484831`; staging also rendered the PostgreSQL-backed newsroom route. Full screenshots, browser image waterfall, LCP/CWV measurement and whole-site accessibility review remain open. Handoff: `docs/audit/handoffs/M116-NEWSROOM-IMAGE-PERFORMANCE.md`.


## M117 — Homepage news rotator reduced-motion behavior (2026-12-01)

- The auto-rotating newsroom ticker now stops when the visitor prefers reduced motion; its slide transitions and breaking badge pulse also become static. Active timeouts are cleared when the setting changes or the component unmounts.
- The homepage top-story carousel already paused rotation under reduced motion; added transition/transform overrides to its slides and controls so it no longer animates during manual navigation either.
- Added source regression coverage for both rotators. Local engine suite passed 313/313. Exact source head `fc3c2ed5688e113149a51bdaaf48b7b8d1634389` passed isolated verification `46654161823`, native Cloudflare/Vinext build `46654161830`, and protected staging `46654161763`. Handoff: `docs/audit/handoffs/M117-NEWS-ROTATORS-REDUCED-MOTION.md`.
- Full screen-reader, keyboard, browser preference-toggle, and page-level accessibility review remain open. No production routes or data changed.


## M118 — Match browser accessible back control (2026-12-01)

- Protected visual audit run `46665431066` rendered `/matches` successfully at 320px and 1440px and captured 38 page/viewport states. Its only serious axe finding was an unnamed icon-only back link on `/matches`; the earlier route smoke 404 was transient because the later visual audit and page checks returned HTTP 200.
- Added a screen-reader name and hid the decorative chevron from the accessibility tree; added a regression assertion to the Media navigation suite.
- Exact head `d7e5faafb993dc75b129553f50f1024c1233b545` passed isolated verification [46692949570](https://github.com/MketyDigital/Factsport/actions/runs/46692949570), native Cloudflare build [46692949518](https://github.com/MketyDigital/Factsport/actions/runs/46692949518), and protected staging [46692949945](https://github.com/MketyDigital/Factsport/actions/runs/46692949945). Staging rendered all 38 page/viewport states; axe reported zero serious findings, including `/matches` at 320px and 1440px. I inspected the 320px and 1440px match-center captures; their route is readable and has no horizontal overflow. The single visible fixture in staging means broad competition/data coverage still needs production-source acceptance. No production deployment or routing change occurred.
