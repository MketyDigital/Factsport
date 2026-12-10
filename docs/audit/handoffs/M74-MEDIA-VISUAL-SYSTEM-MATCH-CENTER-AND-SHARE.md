# M74 — Factsport Media 2D/2.5D visual system, match center and social-preview foundation

**Date:** 2026-11-16  
**Branch:** `refactor/factsport-v2`  
**Status (updated 2026-12-10):** Media source work through M179 is staged on the protected Worker and verified on exact head 5fdc72c6e24ab4b6a040f79f103eeb0432e0e2c7: isolated verification, native build and app staging passed; the 44-case route/viewport audit found zero serious axe issues and confirmed the About attribution. The Azure Flex live-poller package is deployed and its protected registration/deactivate/Table smoke passed in the handoff, but no active live-room runtime/fallback acceptance has been observed. The latest staging data probe found 354 matches, 6 populated competitions, 1 provider, 0 live rows, 336 source-row timestamps older than 24 hours and 227 overdue Football-data fixtures without ESPN links. Sports-data freshness/parity, actual live-room runtime, owner identity/RBAC, stream rights, AdSense/legal/consent, public crawler/OG, performance, restore and rollback acceptance remain **NOT VERIFIED**.

## 1. Owner instruction and relationship to existing plans

The owner requires the existing Factsport V2 Media experience to become premium visual sports media rather than text-heavy: homepage, live/matches, league/standings, match center and **all** match-details tabs, news/highlights/social preview/sharing. Use 2D/purposeful 2.5D and selective 3D where supported; no heavy 3D/WebGL default or fake source data. It must look attractive on mobile and desktop, remain fast, AdSense-safe, SEO/crawler-friendly, accessible, and integrated with two-in-one product ownership (Factsport.com **Media** first; separate `predict.factsport.com` Prediction).

This is explicitly integrated with master `docs/audit/ROADMAP.md` **M1, M8 and M10**, plus `docs/audit/PRODUCTION-EXECUTION-PLAN.md`. Both governing documents were edited during M74. This milestone is the **first implementation slice**, not a claim that the complete multi-page visual redesign is finished.

The M70-M73 owner decisions remain binding: archived D1 scripts never active; anonymous Media chat/MOTM without accounts; Prediction stays separate; approved Stream.io room studio remains; owner rejected paid Cloudflare Stream hosted VOD; no new ad code/monetization assumptions.

## 2. Source baseline and files inspected

Starting from the branch containing handoff `M73-ACCOUNT-FREE-MEDIA-CHAT-MOTM-POSTGRES.md`, source inspected:
- `docs/audit/ROADMAP.md`, `docs/audit/PRODUCTION-EXECUTION-PLAN.md`, and M73 community handoff.
- `app/page.tsx`, `HeroMatchCards.tsx`, `CompactMatchRow.tsx`, `MatchRow.tsx`, `MatchesClientView.tsx`, `MatchHeaderClient.tsx`.
- `StatsLineupsTabs.tsx`, `PitchLineup.tsx`, `MatchTimeline.tsx`, `LiveStandings.tsx`, `MiniStandings.tsx`, `MatchMobileHub.tsx`.
- `app/standings/page.tsx`, `app/match/[id]/page.tsx`, `app/api/og/route.tsx`, `ShareButton.tsx`, `app/globals.css`.

**Key preexisting capabilities to preserve:** the 2D pitch, formations, event chronology, match time, tabs, canonical IDs, live ESPN frontend, conditional public media, standings stage/group logic, existing OG `versus` and `pitch` formats and rights-reviewed social outbox. The original social generator was already substantial (not missing) and should be **extended** rather than replaced.

## 3. Implementation committed

### Visual foundation and match details
- `app/components/VisualStatCompare.tsx`: new accessible team-side stat card with large numeric values, descriptive label and proportional color bars. Parser accepts only finite nonnegative numbers, including percentages, and retains `null`/unknown as unknown. A 0–0 stat uses a neutral track instead of showing invented 50/50 dominance.
- `StatsLineupsTabs.tsx`: replaced tiny `StatRow` bars with visual cards in a responsive grid, removed fabricated `50%` possession and default `0` shots/corners/fouls/saves, preserved original lineup/pitch and player rating tools, kept the event timeline full width. Direct or derived shots only display when valid provider values exist.
- `PitchLineup.tsx`: enhanced the existing 2D pitch with a subtle green gradient, elevated player tiles and a descriptive pitch group label; existing starting XI, formation, substitute cards and behavior retained. Removed fake click affordance/entrance animation from static player markers.
- `app/globals.css`: centralized `fs-visual-panel`, `fs-visual-card`, `fs-visual-card-interactive`, live status and standings rank tokens. All hover lift effects respect `prefers-reduced-motion`; no JavaScript 3D runtime/WebGL/canvas dependency introduced.

### Homepage and matches
- `HeroMatchCards.tsx`: deeper, larger and keyboard-focus-visible featured match panels, with existing imagery, crest/media markers and score data retained. Fixed the shared fetcher invocation to pass **canonical match ID** and ignore backend `stale:true` results—important because the M71/M72 V2 ESPN reader deliberately rejects legacy-ID-only calls.
- M161 adds current-page semantics to homepage league links and a keyboard-operable Matches/Standings tablist with persistent, labeled panel targets. Inactive content remains unmounted, preserving the lazy standings render. The featured match strip is a named keyboard-scrollable region; a missing live clock stays blank instead of being replaced by an invented “ON GOING” value.
- M162 replaces the home mini-table's guessed top-four/last-three movement colors with neutral rank presentation, semantic table headers and safe count values. It adds explicit standings-unavailable links (including a group/knockout explanation for Champions League) and rejects unsupported league mappings rather than silently rendering Premier League rows. The homepage loading state is announced, and the no-fixture message no longer guesses that a season break caused the empty list.
- M163 removes the unused client settings fetch from the homepage match-data initialization path; the fetched ID was not used to select featured cards, but delayed or failed settings responses could hold Match Center behind its loading skeleton. Public announcements retain their existing scoped settings read.
- M164 wires the admin-selected `featured_match_id` into the narrow public featured-match view, orders it first and lets it bypass the normal date window. The staging migration workflow auto-ran on that push and applied one pending schema migration (version 59); it changed the view/grant only and did not deploy the app or write match data. M165 now gates staging migration application to manual dispatch, and its push-triggered run was skipped. No further migration/app staging work is authorized before the consolidated Media window.
- M166 turns the bottom homepage links into a named navigation region, adds visible keyboard focus, gates press/hover transitions on motion preference, and hides decorative icons from assistive technology. Exact-head isolated verification `47978481571` and native build `47978481546` passed.
- M167 catches failed PostgreSQL reads for homepage editorial/highlight/featured data and the main match window. A failed match-window query now renders an unavailable status, while a successful empty query still renders a neutral no-fixtures message. Exact-head isolated verification `47980661722` and native build `47980661760` passed.
- `CompactMatchRow.tsx`: cohesive elevation and focus treatment for fixture/result cards; same canonical-ID and stale-fallback correction. No new live polling cadence, media permissions or Prediction data path introduced.

### Standings
- `app/standings/page.tsx`: preserved semantic `<table>`, group/knockout structure, all columns, team links, existing promotion/relegation logic and form display. Added elevated container, visible rank pill, strong points capsule and bigger accessible W/D/L form chips. Did **not** invent new movement/qualification logic.
- `generateMetadata` now restricts the league used in social card generation to the existing `LEAGUE_MAP` keys, UTF-8-safe encodes the payload and includes exact 1200x630 Open Graph image plus `summary_large_image` metadata.
- `app/api/og/route.tsx`: added `type: 'standings'` to the existing `ImageResponse` engine, with league branding, layered typography and an abstract decorative chart. **It is explicitly a league preview, not a fabricated ranking**. Original `versus` and `pitch` modes untouched; no new third-party image generator, logo download or paid service.

### Tests
- `tests/media-visual-system.test.cjs`: six focused tests: execute the actual visual-stat parser via Node VM; assert no invented defaults and retained timeline/pitch; confirm canonical live fetch + stale-protection in two card families; assert semantic standings rank/points/form; assert existing OG renderer reused and original share formats intact; preserve pitch formations/bench and lightweight accessible depth.

Selected commits in implementation order:
- `d6dcdee` reusable stat card; `1db19cc` Stats tab integration; `d50890d` depth tokens; `4f4f573` homepage hero/canonical match.
- `6217ea7` match list card; `7a21730` standings presentation; `1517d0f` correct rank JSX; `60ff810` full-width timeline.
- `a9f2dc6` OG standings template; `db82bf2` standings metadata; `b44e9fb` regression tests; `c3e3fd0` and `93a1da0` correct regex escapes; `36af1fa` neutral 0–0 stat bar.
- `b136941` pitch depth; `6aaf63c` pitch regression; `1424140` renderer-compatible OG styling.
- `57ec97f` master roadmap M8 expansion; `3a65a5d` execution plan M74 gates.

## 4. Not implemented / nonclaims

**NOT** claiming the full visual redesign of the entire site is complete:
- M154 adds a newsroom search entry point to the existing V2 published-story search and gives all article cards one accessible visual system with excerpts. M155 applies one accessible card layout to the Highlights grid and keeps incomplete scores unknown. M156 adds keyboard focus and reduced-motion-safe hover behavior to competition-directory cards. M157 labels the team form sequence and improves the H2H disclosure, safe fallbacks and keyboard focus. M158 improves match-detail knockout-stage controls and avoids refetching competition data on every stage selection. M159 removes the invented 0-minute fallback and labels the match timeline as an event list. M160 removes unverified qualification/relegation zones from standings and adds table semantics/focus support. The newsroom, Highlights, competition hub and match details still need responsive/browser, assistive-technology and rights acceptance; deeper standings cards remain in the wider visual review.
- M161 addresses homepage league-current state, match-center tab semantics and keyboard operation, featured-strip navigation semantics, and the missing live-clock fallback. It does not close responsive/browser or assistive-technology acceptance.
- M162 addresses mini-standings correctness, empty-state visibility and accessibility. Homepage/fixture browsing still needs the broader visual, responsive, browser, performance, rights and real-data acceptance in M74-B/M74-E.
- M163 removes a redundant homepage request before match rendering. M164 subsequently wires the admin-selected `featured_match_id` into the narrow featured-match read model.
- Tactical pitch improvements, shot location and momentum require provider-sourced positions/events; no fictitious shot maps or invented metrics.
- Match tabs (overview, chat/MOTM, H2H, live table and video) need coordinated mobile/desktop UI review. The later M84 owner-approved boundary removes Prediction entry and probability UI from the public Media match page; Prediction remains separate under P9B. Do not restore a Prediction tab to Media without a new owner decision.
- The article social card is now source-implemented and authorized-staging-smoke-verified (2026-11-20). FT, lineups and verified MOTM templates remain, as do production OG crawler, rights and expiry validation. The article card uses bounded editorial text and does not fetch remote images. The generic OG renderer is not an authorization mechanism for external image URLs; inspect and harden remote image-fetch policy before using rights-sensitive artwork.
- No real browser screenshots, mobile interaction testing, contrast audit, Core Web Vitals measurement, semantic screen reader audit or Cloudflare ImageResponse/preview crawl have been executed.
- At M74 handoff time, no code had been deployed. On 2026-11-20 the current branch was rebuilt and deployed to the separate staging Worker only; production DNS, routes and data were not changed. No chat/MOTM enablement, D1, AdSense, paid Cloudflare Stream or Stream.io rooms were changed.

## 5. Acceptance criteria and rollback

1. Run `npm run test:engine`, `npm run typecheck`, `npm run build:vinext` on the latest V2 head. Correct all failures. Source tests alone do not prove TypeScript/Vinext compatibility.
2. Protected Cloudflare staging: browser screenshots at 320px / 375px / 768px / 1440px on homepage, matches fixtures/results, league/group standings, match scoreboard, stats, lineups, timeline, chat/MOTM, and article preview; no overflow or low-contrast labels.
3. Compare real ESPN data for null scores, 0–0, partial possession, missing shots, changing status/clock and 3s updates. Cards must not propagate `stale:true` payloads, lose media URLs or change eligibility/scoring systems.
4. Inspect keyboard navigation, accessible names for all stat bars/player pitch/form indicators, reduced-motion behavior, actual 1200x630 generated card, X/Facebook/WhatsApp/Telegram crawler images and no false rankings.
5. Verify brand consistency, image rights/provenance, safe social remote images, and AdSense content/ad-position separation. Avoid monetizing interactive chat/Prediction pages through unapproved ad integrations.
6. Rollback individual M74 source commits or restore previous components/OG template; no migration or data rollback is required for this UI slice.

**Next actions:** finish source review, then run one consolidated staging and browser acceptance pass using the current handoffs, including M138/M139's single-scheduler rule and M175's gated Azure live-poller wiring. Resolve data/runtime findings, complete every owner/legal/rights/recovery gate, then review the Media-only production cutover package with the owner. See `docs/audit/handoffs/M175-LIVE-POLLER-STAGING-HANDOFF.md` for current status.

## 11. 2026-12-08 — M154 newsroom search and card consistency

- Added a labeled search form on `/news` that routes to the existing server-side published editorial search. The search remains limited to the V2 public editorial projection and honors its backend readiness gate.
- Unified the remaining article cards under the same responsive editorial card treatment, visible keyboard focus ring and excerpt layout; removed the split first-half/second-half markup.
- Added regression coverage for the search entry and shared card structure. This closes the source-level newsroom search/card consistency slice only; mobile/desktop screenshots, keyboard review and actual published-data acceptance remain open.

## 12. 2026-12-08 — M155 Highlights card consistency

- Replaced the duplicated first-half/second-half highlight markup with one responsive card component and removed the empty grid row between them.
- Added a visible keyboard focus ring, an accessible new-tab name for approved external highlight links, decorative logo treatment, and safe date display.
- Scores render only when both values are complete nonnegative safe integers; missing/undefined values remain undisclosed. Rights provenance, actual published-data behavior and browser visual acceptance remain open.

## 13. 2026-12-08 — M156 competition directory focus and motion

- Added visible keyboard focus to the League Tables shortcut and every competition card; card lift is now limited to motion-enabled visitors.
- Removed the empty spacer element between the directory introduction and grid. Competition list, source rows, route targets and data readiness behavior are unchanged.
- Added a source regression check for keyboard focus, reduced-motion behavior and placeholder removal. Visual/browser acceptance remains open.

## 14. 2026-12-08 — M157 match form and H2H accessibility

- Added a visible keyboard focus ring and expanded/collapsed semantics to the recent-meetings control. The controlled panel stays present while collapsed and is hidden from display until expanded.
- Labeled team form sequences for assistive technology and made the form markers decorative. H2H counts now reject malformed and negative values; missing outcome totals are stated as unavailable rather than shown as three zero counts.
- Recent meeting dates and scores use explicit unavailable markers when source values are invalid. H2H bar transitions respect reduced motion.
- Added source regression checks. Exact-head CI and responsive browser/screen-reader review remain open; no staging deployment is included.

## 15. 2026-12-08 — M158 match-detail standings controls and fallback accuracy

- Added keyboard focus and pressed-state semantics to knockout stage controls.
- Moved stage selection out of the competition fetch dependencies so choosing a stage no longer reissues standings and fixture requests. The existing one-minute refresh remains.
- Empty team names no longer match every standings row. Invalid scores and dates show as unavailable, and the made-up `Stadium Arena` fallback is removed.
- Added source regression assertions. Exact-head CI and browser acceptance remain open; no staging deployment is included.

## 16. 2026-12-08 — M159 match timeline semantics and unknown minutes

- Removed the ESPN commentary transform's invented `0'` when an event has no display minute. The timeline renders only a valid minute or an explicit unavailable marker, and handles numeric or malformed values without throwing.
- Exposed timeline events as a labeled list, treated unknown team-side values as neutral, and provided safe fallback text for missing event/player labels.
- Kept the timeline's entry/hover motion disabled for reduced-motion visitors and added source regression checks. Exact-head CI and live-browser review remain open; no staging deployment is included.

## 17. 2026-12-08 — M160 standings rule accuracy and accessibility

- Removed unverified generic top-four Champions League and bottom-three relegation bands. No season/competition rule input exists in this page, so standings now display the provider position and facts without implying qualification outcomes.
- Added table captions, column scopes, team row headers, visible link focus, and a keyboard-focusable horizontal scroll region. Recent form markers receive explicit assistive names; navigation announces the selected league.
- Updated metadata to describe provider-sourced standings/form without generic race or relegation claims. Source regression checks cover no guessed zones and table semantics. Exact-head isolated verification and native build passed; browser review remains open. No staging deployment is included.

## 18. 2026-12-08 — M161 homepage match-center accessibility

- Marked the current For You or selected-league link with `aria-current="page"`, added visible keyboard focus and reduced-motion transition handling, and named the league navigation and Match Center section.
- Implemented a two-tab Matches/Standings widget with `tablist`, `tab`, and `tabpanel` relationships, selected and roving-tabindex state, and Arrow Left/Right plus Home/End keyboard navigation. Both panel targets remain present, while only the selected panel's content mounts to preserve the lazy standings render.
- Replaced the featured-match strip's invalid label on a generic container with a named section and keyboard-focusable labeled scrolling region. A missing live clock no longer displays “ON GOING”; a source-provided clock remains visible.
- Added source regression checks for league state, tab keyboard behavior and panel semantics, the featured scrolling region, and unknown-clock behavior.
- Local source checks: `git diff --check`, `npm run test:engine` (401/401), `npm run typecheck`, and `npm run build:vinext` passed. Exact-head CI and browser acceptance remain open. No staging deployment is included.

## 19. 2026-12-08 — M162 homepage standings snapshot accuracy

- Removed top-four and last-three color cues from `MiniStandings`; the data reader has no verified competition movement rules. The compact view now uses a caption, column scopes, team row headers, neutral ranks and safe nonnegative integer display.
- Replaced the unsupported blank Champions League tab with a message explaining that full group/stage tables are available on the standings page. Empty/error states link to the full standings; an unmapped league no longer falls back to Premier League standings, and production with the PostgreSQL backend disabled no longer renders a blank tab.
- Added an announced homepage loading state and replaced the guessed “Season Break” empty message with a neutral fixtures-unavailable message.
- Added regression checks for the mini-table semantics, lack of movement styling, safe league mapping, unavailable states, and homepage loading/empty state copy.
- Local source checks: `git diff --check`, `npm run test:engine` (402/402), `npm run typecheck`, and `npm run build:vinext` passed. Exact-head CI is pending. No staging deployment or browser acceptance is included.

## 20. 2026-12-08 — M163 homepage render independence

- Removed the `HomeDashboardClient` request to `/api/settings` and the unused `featuredMatchId` state dependency. Fixture grouping now runs when the server-provided match props arrive instead of waiting for an unrelated settings response.
- Kept `/api/settings` in use for public Media announcements through `PublicMediaAnnouncement`; the endpoint still returns only Media-owned public fields.
- Updated the homepage read-path regression check to protect both behaviors: match rendering does not fetch the endpoint, while announcements retain the read.
- Local validation: `git diff --check`, `npm run test:engine` (402/402), `npm run typecheck`, and `npm run build:vinext` passed. Exact-head isolated verification `47976268694` and native build `47976268562` passed. No staging deployment or browser acceptance is included.

## 21. 2026-12-08 — M164 admin-selected featured match read model

- Added additive migration `0059_factsport_featured_match_pointer_read_model.sql` to extend the safe `public_featured_matches` view with the admin-selected Media homepage fixture and an explicit `is_admin_featured` flag. Grants remain SELECT-only for `factsport_v2_reader`; no underlying table access or data write was added.
- Updated `listPublicFeaturedMatches` to include the pinned row even outside its ordinary 24-hour-past/48-hour-future window and sort it ahead of ranked featured fixtures. The home hero preserves that order and includes the curated row even when its kickoff is not today.
- Added regression checks for the additive view migration, safe role grant, query priority and date-window override.
- Local validation: `git diff --check`, `npm run test:engine` (403/403), `npm run typecheck`, and `npm run build:vinext` passed. Exact-head disposable database verification `47977016779`, isolated verification `47977016845`, and native build `47977016857` passed. The exact staging migration run `47977016915` reports `appliedCount=1`, `totalMigrations=60`, `firstVersion=0`, `lastVersion=59`. This migration was applied outside the intended consolidated staging window due to the automatic push trigger; it is a view/grant update, and no app deployment or match data write occurred.

## 22. 2026-12-08 — M165 staging migration manual gate

- Changed `.github/workflows/v2-db-migrate-staging.yml` so staging migration application requires `workflow_dispatch`; push-triggered runs skip the database job. The concurrency group now cancels an active migration run if a later commit enters the same group.
- M165 isolated verification `47977468852` passed. Its push-triggered staging migration run `47977469082` was skipped. The M164 run completed before this guard was committed, so this change did not cancel it retroactively.
- Future migration pushes will not apply to staging automatically. Migration 0059 is already in the staging schema; no further staging operations are included here.

## 23. 2026-12-08 — M166 homepage quick-link accessibility

- Labeled the bottom Matches, Tables, News and YouTube cards as the `Explore FactSport` navigation region.
- Added visible keyboard focus rings, limited scale/transition effects to motion-enabled visitors, and marked the four icons decorative.
- Added a regression check for all four destinations, focus treatment, motion preferences and icon semantics.
- Local validation: `git diff --check`, `npm run test:engine` (404/404), `npm run typecheck`, and `npm run build:vinext` passed. Exact-head isolated verification `47978481571` and native build `47978481546` passed. No staging deployment or browser review is included.

## 24. 2026-12-08 — M167 homepage read-failure states

- Wrapped PostgreSQL-backed editorial, highlight and featured-fixture reads so one unavailable view does not reject the homepage render.
- Wrapped the main PostgreSQL match-window read and report its failure separately from a successful query that returns no fixtures.
- Added an accessible retry-oriented message for the unavailable feed; retained a neutral no-fixtures message for a valid empty window.
- Added source regression coverage for all guarded reads and both user-visible states. No database schema, staging deploy or data operation is included.
- Exact-head isolated verification `47980661722` and native build `47980661760` passed.

## 25. 2026-12-08 — M168 public Media read-failure states

- Guarded the public newsroom listing, search, article, highlights, matches, live coverage/studio and competition readers against PostgreSQL errors. A failed reader now produces a clear unavailable state instead of an empty-results claim or a failed route.
- Kept independent content reads isolated where possible: live match coverage can fail while studio settings still render, studio settings can fail while the live list still renders, and optional article recommendations do not break the article.
- Preserved valid empty states and article not-found behavior. A missing article remains a 404; a reader outage is reported as temporary unavailability.
- Added eight source regression checks, including confirmation that standings already distinguishes unavailable data from a genuine empty table.
- Local validation: `git diff --check`, `npm run test:engine` (413/413), `npm run typecheck`, and `npm run build:vinext` passed. The build retains existing Vinext optimization, sourcemap, middleware and route-classification warnings. Exact-head isolated verification `48006676043` and native build `48006676020` passed. No migration, staging deployment or data operation is included.
- M168 improves route resilience but does not close M74 acceptance or the M119 cutover gates.

## 26. 2026-12-08 — M169 match-detail read resilience

- `/match/{id}` now shows a retry-oriented unavailable state when its canonical match lookup errors, while a successful lookup with no row remains a true 404. Metadata becomes noindex during lookup failure.
- Playback, ESPN enrichment, recent form, ticker fixtures and announcement settings are isolated from the core match render. A failed supplemental read is announced, and canonical match data remains available if optional ESPN enrichment unexpectedly throws.
- Invalid fixture timestamps no longer throw while building SportsEvent JSON-LD; the invalid start date is omitted and the page surfaces its degraded-data message.
- `/embed/{id}` now distinguishes a failed match lookup from a missing match, and playback/announcement lookups run independently.
- Added seven focused source regression checks. Local validation: `git diff --check`, `npm run test:engine` (420/420), `npm run typecheck`, and `npm run build:vinext` passed. The build keeps existing Vinext import-optimization, sourcemap, middleware and route-classification warnings. Exact-head isolated verification `48023365722` and native build `48023365440` passed. No migration, staging deployment or data operation is included.
- M169 hardens rendering but does not establish player-stream availability, provider freshness, M74 browser acceptance or M119 cutover readiness.

## 27. 2026-12-08 — M170 runtime Worker and D1 boundary audit

- Scanned active `app/`, `lib/`, `workers/` source and the root Wrangler JSONC/TOML configs for direct calls to the archived `live-api.factsport.com`, `chat-api.factsport.com`, and `fse.mkpoikankes.workers.dev` endpoints, plus D1 runtime bindings/client APIs.
- The active source/config tree contains no matches. The active fast-live path remains same-origin V2 WebSocket/Durable Object plus the canonical PostgreSQL snapshot; public chat and MOTM use same-origin PostgreSQL routes.
- Added two repository-wide regression tests so a future runtime or Worker-config change cannot silently reintroduce those legacy endpoints or D1.
- This is a source-tree audit only. It does not inspect previous Git objects, live Cloudflare account scripts, deployed routes, bindings or D1 databases.
- M170-only local validation recorded 422/422 engine tests, typecheck and Vinext build. The combined M170/M171 source commit `d611032c` passed engine tests (425/425), typecheck, Vinext build and diff checks; exact-head isolated verification `48027878363` and native build `48027878366` passed. No staging deployment or Cloudflare account operation is included.

## 28. 2026-12-08 — M171 competition coverage and standings routes

- Replaced the tournament hub's separate ten-entry list with a shared catalog containing all 26 competitions accepted by the ESPN reconciliation source. The directory, detail routes, matches API and live directory now use the same supported names; match groups use the catalog's knockout-format classification.
- The directory badge now appears only when a competition has both provider-backed table data and a supported standings route. The five supported league tables remain Premier League, La Liga, Bundesliga, Serie A and Ligue 1. Cups and international competitions show fixtures/results without a dead or misleading table link.
- The homepage mini-standings uses the shared catalog and links unsupported tables to their competition pages. Unknown competitions link to the directory. `/standings?league=<unsupported>` now returns 404 and noindex metadata; `/standings` still opens the default Premier League table.
- Added regression coverage for exact catalog parity with ESPN reconciliation, shared route usage, the five standings routes, unsupported mini-table navigation and unknown standings rejection. Source commit `d611032c` passed engine tests (425/425), typecheck and Vinext build; exact-head isolated verification `48027878363` and native build `48027878366` passed. The consolidated browser/staging review remains pending.
- No staging deployment, database migration, scheduler change or Cloudflare account operation is included.

## 10. 2026-11-23 — match-center visual continuation

- Owner reports the Entra callback issue is addressed; this is not by itself evidence of the full editor draft/review/publish/unpublish/logout journey.
- Began the remaining M74-A scoreboard work in `app/components/MatchHeaderClient.tsx`: larger responsive team and score panels, clearer status and match metadata, keyboard-focus visibility, decorative-image semantics, and null-safe score display that does not invent a 0–0 result. Existing match data, live updates, status logic, canonical navigation and media behavior are retained.
- Added a source regression assertion for responsive/focus behavior and unknown-score preservation. At that checkpoint, the local engine suite (293/293), TypeScript and Vinext build passed on the working tree. No exact-head CI, protected staging visual inspection or mobile/desktop screenshots have yet run for that change.
- Continued the shared Media shell: navigation now exposes Home, Matches, Live, Standings, Leagues, News and Highlights with readable labels, current-route state and keyboard focus. Prediction account routes are omitted, and `RootLayout` continues to render no Media shell on the private Prediction host. Added a navigation-boundary regression test. Final local engine suite (294/294), TypeScript and Vinext build passed; exact-head staging and real desktop/mobile screenshot review remain open.
- Route audit found that the private Prediction hostname still received the shared `/` Media page content without its shell. The root page now returns a separate noindex FactSport Predict sign-in/register entry before querying Media homepage data. This does not change auth, gameplay, VIP, payment or account logic. Tests cover host separation and no Media data read on that branch. Final local engine suite (295/295), TypeScript and Vinext build passed; exact-head staging and real desktop/mobile screenshot review remain open.
- This is one M74-A visual increment, not completion of M74 or the full frontend repositioning. News, highlights, match tabs/lineups/timeline, standings/league pages, accessibility and browser visual review remain open. Public Media stays separate from Prediction (M84/P9B); Factsport TV remains later P10.


## 7. 2026-11-20 follow-up — article share card

- Added the Factsport-owned text-only `article` renderer to `app/api/og/route.tsx` and connected article Open Graph/Twitter metadata in `app/news/[slug]/page.tsx`. Input text is bounded; no remote image is fetched by this card.
- Added regression coverage in `tests/media-visual-system.test.cjs`.
- Added a staging smoke to `.github/workflows/v2-app-staging.yml` that sends a temporary staging-token-authorized article preview payload and requires a non-empty `image/png` response.
- Source commits: `13f3a98`, `5487dfb`, `7f5a370`, `aef7cdb`, and smoke check `8b29c75`.
- Verification: native vinext build `44702832677` passed; isolated verification `44703313261` passed; protected staging deploy and smoke `44703313309` passed, including the article PNG check.
- A direct unauthenticated browser request to staging `/api/og` returned the staging gate's 404. This is not public crawler acceptance. Re-test the generated metadata and card on a public production-like host after route policy is defined, without exposing the staging token.
- Remaining M74 acceptance is unchanged: all-tab/mobile/desktop screenshot review, accessibility/contrast, Core Web Vitals, licensed imagery and remote-image policy, FT/lineup/verified-MOTM templates, and full article/news/match/standings route review. No production cutover.


## 8. 2026-11-21 follow-up — result and starting-XI social cards

- Added dedicated text-only result and starting-lineup OG templates in `app/api/og/route.tsx`. Full-time cards require valid nonnegative integer scores; lineup cards require eleven named starters for each team. Neither template fetches remote logos or player imagery, and incomplete source data returns an unavailable card.
- M114 adds a dedicated live-match preview using only team names, league and source scores; unknown scores stay unknown. The generic versus template remains for upcoming/other match states.
- M115 adds a finished-match fan-vote preview only for a unique persisted leader from the public MOTM totals. It is labeled as a fan poll, never an official award; ties or unavailable data fall back to the result preview.
- M116 defaults newsroom card artwork to lazy loading/async decoding and gives the lead-story/article hero images eager high priority. Newsroom image hover transitions now respect reduced-motion preferences; actual CWV still needs measurement.
- M117 stops NewsTicker auto-rotation for reduced-motion visitors, clears any pending transition timer, and removes ticker/headline-carousel slide transitions for that preference.
- Match-page metadata selects result cards only for finished matches with valid scores and lineup cards only for upcoming matches with complete starting elevens. Existing versus metadata remains for live or incomplete matches.
- Removed Prediction wording from the public match-page title metadata. This does not close the full route/product separation or Prediction release.
- Added staging smoke checks requiring non-empty 1200×630 PNG responses for both templates. Source commits: `5663872`, `ab90b16`, `5755f2f`, `5429f86`, `8803c41`.
- Exact-head staging/build results, image inspection, actual route metadata, public crawler delivery, licensed asset policy, accessibility and mobile acceptance remain unverified. See [M83](./M83-MATCH-SHARE-CARDS.md).


## 9. 2026-11-22 follow-up — M88 exact-head staging evidence

The exact source commit `418edd7400e053e27b6bcb020c00b1e5fe695f5b` passed isolated verification [45044116175](https://github.com/MketyDigital/Factsport/actions/runs/45044116175), native Cloudflare build [45044116156](https://github.com/MketyDigital/Factsport/actions/runs/45044116156), and protected Cloudflare staging [45044117315](https://github.com/MketyDigital/Factsport/actions/runs/45044117315). The protected run rendered PostgreSQL-backed `/matches` and a real `/match/{id}`, checked public match-content isolation, and returned 1200×630 PNGs for article, result, and lineup share-card smoke inputs. The read-only database probe and Entra protocol-boundary checks also passed.

This closes the earlier claim that exact-head staging smoke was pending. It does not close visual inspection of generated cards, actual route metadata/crawler delivery, all-tab/mobile/desktop screenshots, accessibility/contrast, Core Web Vitals, editorial rights/provenance, remote-image policy, the complete news/standings/live/match lifecycle, or authenticated Entra editor publish/unpublish/logout. Those remain open M74/P9A acceptance gates. The staging smoke is a renderer/runtime check, not a visual or public-crawler review. No production cutover occurred.


## 10. 2026-11-22 follow-up — PostgreSQL-backed homepage/news staging

After the M88 match-detail repair, reviewed migrations 0006, 0007, 0024 and 0025 and enabled `FACTSPORT_EDITORIAL_BACKEND=postgres` plus `FACTSPORT_HOMEPAGE_BACKEND=postgres` only in the separate V2 staging Worker. Existing Cloudflare reader/editorial Hyperdrive bindings and migration-granted public views are used. The staging workflow now requires authorized `/` and `/news` page responses with expected navigation/headings.

Exact branch head `2c79d0fec4072c57654be8d8b4aebb16fa5e7e6c` passed isolated verification [45045456878](https://github.com/MketyDigital/Factsport/actions/runs/45045456878) and protected Cloudflare staging build/deploy [45045456852](https://github.com/MketyDigital/Factsport/actions/runs/45045456852). This validates the server-rendered paths. It does not establish that public articles, highlights, or featured rows are populated, nor close M74 responsive visual review, crawler, rights, accessibility, performance, complete match lifecycle or editor publish workflow. Production remains unchanged.


## 12. 2026-12-10 follow-up — exact-head staging and remaining acceptance

Exact-head staging 48489269038, isolated verification 48489268984, and native build 48489269009 passed on 5fdc72c6e24ab4b6a040f79f103eeb0432e0e2c7. The browser audit captured 44 route/viewport states, with zero serious axe findings, and verified that the About page visibly displays the required Football-data attribution. The prior /live empty-state contrast issue was fixed. This closes the staging route/visual gate for that commit; the run is not a production cutover or live-provider acceptance.

The latest read-only database probe found 354 matches across 6 competitions, 1 provider, 0 live and 30 finished rows, 4 source-row updates within six hours, 336 older than 24 hours, and 227 overdue scheduled Football-data rows with no ESPN linkage. source_updated_at is not a provider poll receipt. The owner reports the Logic App is running; inspect protected action receipts to establish which provider calls succeeded and when. The app staging run does not exercise an active ESPN room because no live fixtures were present in the read-only result.

Still open: fresh multi-competition fixtures, exact ESPN linkage and safe schedule/live/halftime/final transitions; Azure room activation, ingest, Cloudflare fallback and recovery on a current linked live event; player/studio/radio/video source availability and rights; AI draft/evidence and Entra admin/editor roles; social publisher authorization and a controlled receipt; public crawler/social cards, measured performance, AdSense/legal/consent review; database restore and rollback. Keep production Media routing and the current Prediction service unchanged until these evidence gates close.
