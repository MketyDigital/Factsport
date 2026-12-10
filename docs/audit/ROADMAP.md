# Factsport modernization — master roadmap
Status: V2 refactor active; full clean-start database migration chain applied to factsport_v2 on 2026-11-18; broader Media/Prediction acceptance and production remain open | Repository: MketyDigital/Factsport | Branch: refactor/factsport-v2
Updated: 2026-12-10

## Current release order and status — 2026-12-10

- **Owner sequencing correction (2026-12-07):** finish and review the full Media implementation before the next staging deployment. Do not run incremental staging app deployments, media data migrations, or scheduler changes while Media source work is in progress. Once the complete Media scope is ready, run one consolidated staging verification and cutover sequence. The earlier staging evidence and migration 0058 application remain historical; they do not authorize more staging work before this gate.
- **Media source continuation (2026-12-08):** M142 routed homepage sorting, dashboard selection, featured cards, ticker, score labels and fixture rows through the shared match-status classifier. Paused/suspended states now stay live across these surfaces, halftime labels are consistent, scheduled states use the shared provider set, and unknown statuses/scores are not presented as full time or as a result. This is one correctness increment; the remaining M74 visual and data acceptance is open. See `docs/audit/handoffs/M142-MEDIA-UNIFIED-MATCH-STATUS.md`.
- **Homepage acceptance continuation (2026-12-08):** M143 keeps the top-story carousel on a valid slide when its feed shrinks, avoids starting a rotation timer for a single story, respects reduced-motion settings on highlights and thumbnail hover effects, and announces when a highlight opens a new tab. See `docs/audit/handoffs/M143-HOMEPAGE-NEWS-AND-HIGHLIGHTS-ACCESSIBILITY.md`.
- **Live status presentation (2026-12-08):** M144 distinguishes paused and suspended fixtures from half-time in the match header, featured cards, ticker and shared score labels. The shared live classification and subscriptions remain intact; paused labels are amber, do not pulse, and do not display a running clock. See `docs/audit/handoffs/M144-PAUSED-STATUS-CLARITY.md`.
- **Match-detail tab panel relationships (2026-12-08):** M145 keeps a matching panel target present for every available tab and hides inactive panels from assistive technology. This fixes the source-level `aria-controls` gap; real keyboard and screen-reader acceptance remains open for the consolidated staging window. See `docs/audit/handoffs/M145-MATCH-TAB-PANEL-TARGETS.md`.
- **Match-tab focus recovery (2026-12-08):** M146 returns focus to Stats when the selected Table or Live Chat tab is removed and focus falls back to the document body. It preserves focus elsewhere and still needs keyboard and screen-reader confirmation in staging. See `docs/audit/handoffs/M146-MATCH-TAB-FOCUS-RECOVERY.md`.
- **Live page status classification (2026-12-08):** M147 applies shared live/finished/scheduled classification on `/live`, keeps paused/suspended fixtures live, labels unknown states unconfirmed, and preserves missing scores as unknown. See `docs/audit/handoffs/M147-LIVE-PAGE-STATUS-CLASSIFIER.md`.
- **Canonical status across Media (2026-12-08):** M148 extends the shared lifecycle classifier to tournament and league cards, live standings, chat polling, article match cards, and live cache TTLs. Half-time and paused states use calm labels; unknown fixtures are not shown as scheduled or scored results, and standings math requires two valid scores. See `docs/audit/handoffs/M148-CANONICAL-STATUS-ACROSS-MEDIA.md`.
- **Media tab panel targets (2026-12-08):** M149 keeps a matching, labeled panel target present for each Stats/Lineups and Fixtures/Results tab; inactive panels are hidden and inactive content is not mounted. Keyboard and screen-reader acceptance remains part of the consolidated Media review. See `docs/audit/handoffs/M149-MEDIA-TAB-PANEL-TARGETS.md`.
- **League tablist semantics (2026-12-08):** M150 moves the standings link outside the Fixtures/Results tablist, so the tablist contains only its tab controls. The link remains visible beside the selected league heading with an explicit accessible name. Full browser acceptance remains open. See `docs/audit/handoffs/M150-LEAGUE-MATCH-TABLIST-SEMANTICS.md`.
- **Goal Rush motion controls (2026-12-08):** M151 adds a keyboard-accessible pause/play control, honors reduced-motion preferences, and hides the decorative repeated copy from assistive technology. Manual browser acceptance remains open. See `docs/audit/handoffs/M151-GOAL-RUSH-MOTION-ACCESSIBILITY.md`.
- **Reduced motion across live Media (2026-12-08):** M152 gates live-status pulses/spinners/bounce effects to motion-enabled visitors across match cards, live pages, standings, news, chat, player and studio; the player announcement marquee becomes static and wraps when reduced motion is requested. Browser acceptance remains open. See `docs/audit/handoffs/M152-MEDIA-REDUCED-MOTION.md`.
- **Remaining Media transitions (2026-12-08):** M153 gates match-player, studio, live-page, standings, chat, match-detail and shared-shell entrance/ping effects behind motion preference, and makes live audio-level transitions static for reduced-motion visitors. Browser acceptance remains open. See `docs/audit/handoffs/M153-MEDIA-REDUCED-MOTION-TRANSITIONS.md`.
- **Newsroom search and cards (2026-12-08):** M154 connects `/news` to the existing server-side published-story search and unifies article cards with excerpts and a visible keyboard focus ring. Responsive/browser and real published-data acceptance remain open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Highlights card consistency (2026-12-08):** M155 replaces duplicated first/second-half markup with one accessible card, removes an empty grid row, and shows scores only when both values are valid. Rights, browser and real published-data acceptance remain open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Competition directory access (2026-12-08):** M156 adds visible keyboard focus and reduced-motion-safe hover behavior to competition cards and removes an empty spacer without changing competition data or routes. Browser acceptance remains open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Match H2H and form accessibility (2026-12-08):** M157 adds a visible, screen-reader-announced recent-meetings disclosure, protects unknown H2H totals from misleading zeroes, makes invalid dates/scores explicit, and labels the match-header form sequence. Browser/assistive-technology review remains open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Match-detail live standings (2026-12-08):** M158 makes knockout stage controls keyboard-visible and announces selection, prevents stage changes from re-fetching the whole competition every time, avoids matching unnamed teams, and preserves unknown scores, dates and venues as unavailable. Browser acceptance remains open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Match timeline fallbacks (2026-12-08):** M159 stops defaulting missing ESPN event minutes to 0, formats only valid minute values, and exposes event rows as an accessible list. Unknown team side and event detail are kept explicit; reduced-motion behavior remains respected. Browser review remains open. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **Standings rule accuracy and table semantics (2026-12-08):** M160 removes generic top-four qualification and last-three relegation styling because no competition rules are verified in this data model; adds accessible row/column headers, captions and keyboard navigation for horizontal tables. Provider table values remain unchanged. Its exact-head isolated verification and native Vinext build passed; browser review remains open. See `docs/audit/handoffs/M160-STANDINGS-RULES-AND-ACCESSIBILITY.md`.
- **Homepage match-center accessibility (2026-12-08):** M161 gives league navigation a current-page state, implements keyboard-operable Matches/Standings tabs with persistent labeled panel targets, and names the featured-match strip as a keyboard-scrollable region. A missing live clock no longer gets replaced with “ON GOING.” Exact-head isolated verification `47974452927` and native build `47974453026` passed; browser review remains open. See `docs/audit/handoffs/M161-HOMEPAGE-MATCH-CENTER-ACCESSIBILITY.md`.
- **Homepage standings snapshots and empty states (2026-12-08):** M162 removes unverified qualification/relegation color coding from the mini-table, gives it accessible table semantics, provides explicit unavailable states including the Champions League group/stage explanation, rejects unmapped leagues instead of showing a Premier League fallback, and labels the homepage loading/empty states. Exact-head isolated verification `47975323998` and native build `47975323859` passed. See `docs/audit/handoffs/M162-HOMEPAGE-STANDINGS-SNAPSHOT-ACCURACY.md`.
- **Homepage fixture render independence (2026-12-08):** M163 removes the unused public settings request that held Match Center in its loading state, while the announcement continues to use the scoped public Media settings route. Exact-head isolated verification `47976268694` and native build `47976268562` passed. See `docs/audit/handoffs/M163-HOMEPAGE-RENDER-INDEPENDENCE.md`.
- **Admin-selected featured match (2026-12-08):** M164 updates the narrow featured-match view to include the explicitly selected Media match, flags and orders it ahead of ranked fixtures, and lets the homepage show it outside the normal date window. Exact-head disposable database verification `47977016779`, isolated verification `47977016845`, and native build `47977016857` passed. The staging migration workflow also ran on the push and applied one pending schema migration, version 59; see M165 for the corrected manual gate and exact run record. See `docs/audit/handoffs/M164-ADMIN-FEATURED-MATCH-READ-MODEL.md`.
- **Staging migration workflow gate (2026-12-08):** M165 changes staging migration application to manual dispatch only; push-triggered runs are skipped. The M165 guard commit's isolated verification `47977468852` passed and its staging migration run `47977469082` was skipped. The earlier M164 run had already applied migration 0059 before this guard landed. See `docs/audit/handoffs/M165-STAGING-MIGRATION-MANUAL-GATE.md`.
- **Homepage quick-link navigation (2026-12-08):** M166 names the lower homepage route cards as a navigation region, adds visible keyboard focus, respects reduced motion for press/hover effects, and hides decorative icons from assistive technology. Exact-head isolated verification `47978481571` and native build `47978481546` passed. Browser review remains open. See `docs/audit/handoffs/M166-HOMEPAGE-QUICK-LINK-ACCESSIBILITY.md`.
- **Homepage read-failure states (2026-12-08):** M167 catches failed PostgreSQL homepage reads so an article/highlight/featured fixture outage does not fail the whole page, and distinguishes an unavailable match feed from a valid empty fixture window. Local engine tests (405/405), typecheck and Vinext build passed; exact-head isolated verification `47980661722` and native build `47980661760` passed. No staging operation is included. See `docs/audit/handoffs/M167-HOMEPAGE-READ-FAILURE-STATES.md`.
- **Public Media read-failure states (2026-12-08):** M168 extends explicit unavailable states to newsroom listing/search/article, highlights, matches, live coverage/studio, and competition pages. Independent page sections remain renderable when another reader fails; successful empty results remain distinct. Local engine tests (413/413), typecheck and Vinext build passed. Exact-head isolated verification `48006676043` and native build `48006676020` passed. No staging operation is included. See `docs/audit/handoffs/M168-MEDIA-PUBLIC-READ-FAILURE-STATES.md`.
- **Match detail and player read resilience (2026-12-08):** M169 distinguishes a missing fixture from a failed primary read, prevents optional playback/form/ticker/announcement reads from breaking match detail, and makes the embed lookup fail softly. Malformed match timestamps no longer break JSON-LD output. Local engine tests (420/420), typecheck and Vinext build passed; exact-head isolated verification `48023365722` and native build `48023365440` passed. No staging operation is included. See `docs/audit/handoffs/M169-MATCH-DETAIL-READ-RESILIENCE.md`.
- **Legacy Worker and D1 source boundary (2026-12-08):** M170 adds a repository-wide regression guard over active V2 runtime source and Wrangler configs. No direct legacy live/chat/ratings Worker calls or D1 binding/client usage were found. This source audit does not inspect historical Git objects or deployed Cloudflare account scripts. Local engine tests (422/422), typecheck and Vinext build passed; exact-head CI is pending. See `docs/audit/handoffs/M170-MEDIA-RUNTIME-WORKER-BOUNDARY.md`.
- **Competition coverage and route accuracy (2026-12-08):** M171 uses one catalog for all 26 ESPN-supported competitions across the tournament directory, detail routes, match API and live directory. Knockout formats are identified centrally; standings links and badges are limited to the five supported table routes. Unsupported standings queries now 404 instead of silently displaying Premier League data. Engine tests (425/425), typecheck, Vinext build and diff checks passed; exact-head isolated verification `48027878363` and native build `48027878366` passed on source commit `d611032c`. No staging work was run. See `docs/audit/handoffs/M171-MEDIA-COMPETITION-COVERAGE.md`.
- **M74 source closure (2026-12-08):** inventory confirms match-center, homepage, supported competition, share-card and accessibility/reduced-motion behavior is implemented in source. M171 closed the remaining competition-directory/API coverage gap. Source checks pass; measured performance, public crawler/AdSense checks, rights review and full desktop/mobile/assistive browser review still require the consolidated staging window and owner evidence. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- **M172 result-review hardening (2026-12-08):** the media-admin review route avoids row locking the read-only Football-data candidate ledger, and the open review queue uses 100-row keyset pagination with visible keyboard focus. Local engine tests (433/433), typecheck and native Vinext build passed; exact-head isolated verification `48046037845` and native build `48046037806` passed on `740d6a3162dafd123e313085cc809ba7b5ee4db6`. Guarded staging migration run `48072146015` applied migration 0060 to `factsport_v2`: 61 migrations recorded (0–60), one applied, connected as `mketydbadmin`; the temporary migration Worker was deleted. PR #292 was merged as `7a38c32`. Consolidated current-head app/browser acceptance remains pending.
- **M173 AI master-key format flexibility (2026-12-08):** the configured secret is passed through without a required encoding. Existing 32-byte base64url/base64/hex values retain their byte interpretation; any other non-empty string derives AES key material deterministically. The master secret was included in the successful staging deployment with no format gate. Focused key/crypto tests passed 11/11; full engine suite 436/436; typecheck, exact-head CI and native build passed. The guarded migration applied version 0060. See `docs/audit/handoffs/M173-AI-MASTER-KEY-FORMAT-FLEXIBILITY.md`.
- **M174 consolidated Media app staging (2026-12-08):** staging workflow [#1534](https://github.com/MketyDigital/Factsport/actions/runs/48075047741) succeeded on code head `9653cd541029a9f151916bd1c8aaf451f8978fa0`; native Worker deployed at `https://factsport-v2-staging.dry-glitter-7e16.workers.dev`. The read-only DB preflight, protected PostgreSQL homepage/matches/news/search/RSS/share-card routes, deny-by-default checks, and Entra OIDC start/PKCE plus callback state-validation fail-closed checks passed. The browser audit captured 40 page/viewport states with 0 serious axe findings ([artifact](https://github.com/MketyDigital/Factsport/actions/runs/48075047741/artifacts/16175475071)). The sports-data probe still reports 354 matches, 6 competitions, 1 provider, 0 live, 21 finished, 345 source updates older than 24 hours and 217 overdue scheduled fixtures with no ESPN linkage; the source timestamp is a match-row content write, not a provider poll receipt. Data freshness/linkage, real Entra identity and author/reviewer/publisher RBAC, human rights/legal/AdSense/consent review, performance/crawler checks, PITR restore and route/rollback rehearsal remain release blockers. No production route or domain changed. See M173 and the M119 readiness handoff.
- **M175 live-poller handoff (2026-12-09):** fixed the manual app staging workflow's rotating sync token and missing poller URL/primary inputs. The optional Azure primary remains off by default; a stable shared secret is required whenever the staging poller is configured. Added a gated, dedicated Flex Consumption staging helper and corrected the unsupported Flex app-setting guidance. The helper requires the consolidated staging-window flag and has not been executed; no Azure resource or staging deployment was made. The current M174 data snapshot still reports 0 live matches, 217 overdue scheduled rows without ESPN links and 345 rows older than 24 hours. The poller workflow/helper and read-only Logic App receipt inspector passed exact-head isolated verification `48267687056` on `49b8a6d526fe9a125f2f261b3aee56af9e64bc79`; the current source/documentation head passed run `48267810596` on `3f7c6b62339d6dee6512de37e9ace057e22be508` (engine regression, TypeScript, consent/schema contracts, migration inventory and critical Media checks). See `docs/audit/handoffs/M175-LIVE-POLLER-STAGING-HANDOFF.md`.

- Current owner-directed sequence is **Media completion and cutover → Factsport TV completion and cutover → Prediction completion and cutover**. This supersedes the concurrent workstream direction in M93 and the older ordering in M78. Factsport TV becomes the active delivery focus only after Media cutover; Prediction work resumes only after TV cutover. Keep the current Prediction service and host behavior through both earlier releases.
- The current free-play Prediction service and `predict.factsport.com` must remain operational and unchanged during Media and TV releases. Do not add Prediction UI/API or monetization to the public Media surface. Prediction work resumes after TV cutover.
- M129 isolated the `/matches?team=Arsenal` failure to array-bound `ILIKE` matching and replaced it with individually bound alias predicates. M130 corrected two team-route accessibility findings; M131 made the browser audit wait for the client tablist before keyboard checks. M132 added a protected aggregate data inventory. Exact head `196f1978335efe68adddc888e483ce260a976dce` passed isolated verification `47370143331`, native Cloudflare build `47370143092`, and protected staging `47370143362`. Staging returned 344 matches across 6 competitions and 1 provider; 154 rows had source updates within 6 hours, 190 were older than 24 hours and overdue scheduled fixtures, the latest source update was 41 minutes old, and the status classifier found 0 live and 0 finished rows. The initial match date was 2026-11-03 and the latest was 2026-12-21. The browser audit captured 40 page/viewport states with zero serious axe findings. Vercel is not part of this system; Cloudflare is the deployment path.
- The new staging sample confirms that database connectivity and recent writes do not establish usable sports coverage: one provider, six competitions, zero recognized live/finished matches and 190 overdue scheduled rows remain a release blocker. M133 adds aggregate status/competition distributions to the protected probe so the next inspection can identify the stored lifecycle values and coverage concentration. Provider freshness, fixture/status reconciliation, cache behavior, and representative competition coverage remain unaccepted.
- **Media is not cutover-ready.** Remaining release evidence includes representative provider data and freshness/cache/load behavior; real Entra callback and exact issuer/subject identity plus distinct author/reviewer/publisher acceptance; rights and public-content review; page-level keyboard/screen-reader/responsive/performance and crawler metadata checks; owner-confirmed AdSense status/policy/legal/consent; V2 database PITR restore; and route separation and rollback rehearsal. Passing build/staging checks do not substitute for these gates.
- M78 and M93 remain historical decision records. M107 already records the sequential order; this checkpoint makes the latest owner direction authoritative across the roadmap and release plan. See `docs/audit/handoffs/M119-MEDIA-AUDIT-AND-CUTOVER-READINESS.md`.

## Governing decisions
- Preserve original repository and commit history throughout the modernization; repository remains PUBLIC until release and production reactivation. Do not put confidential audit outputs, user data, credentials or Supabase exports in this repo.
- Production is paused. Never deploy or trigger production-writing workflows without approval.
- Football media, live scores, news, fixtures, highlights and match center FIRST; prediction games and VIP SECOND.
- **Runtime scheduling:** Azure Logic Apps is the scheduler/orchestrator for recurring Media operations, including fixtures, provider reconciliation, competitions, AI editorial drafts and social delivery. The fast ESPN viewer feed uses an Azure Function app with one Storage Queue poll chain per active fixture; a Cloudflare Durable Object remains the WebSocket fan-out and direct ESPN fallback if Azure stops delivering. GitHub Actions is reserved for CI, protected builds/deployments, migrations and genuinely one-time operator tasks; do not add GitHub cron workflows for product operations. Retire legacy scheduled GitHub workflows as part of the verified scheduler handoff, not before their replacement is ready.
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
- [ ] **M74-A match center:** enhance scoreboard hero/competition and match status presentation, 2D pitch positioning/responsive bench, event timeline, momentum only where source data is independently available, and stat comparisons; preserve live polling, clock semantics, Stream.io, chat and MOTM. Prediction entry/account actions remain on the separate Prediction surface under M84/P9B and are not a Media match tab.
- [ ] **M74-B homepage and fixture browsing:** image-led editorial hero, featured live fixtures, responsive 2.5D match cards, compact scores/form, highlights, league snapshots, loading/empty states; preserve canonical match IDs, SEO text and AdSense-safe placement.
- [ ] **M74-C standings/league pages:** real rank/points/form chips, promotion/relegation state only from verified competition rules, group/knockout support, mobile readable layout, optional real trend visuals; never imply verified movements without data.
- [ ] **M74-D share templates:** extend existing `/api/og` for approved Media article, preview, live, FT, lineup, standings and MOTM templates. Use authoritative public data, rights-reviewed logos/images, correct social dimensions and canonical URL, no generated fictitious outcomes, and distinct Prediction/Media branding.
- [ ] **M74-E quality:** responsive 320px to desktop, keyboard/screen reader labels, reduced motion, color contrast, image alt, no layout shift, measured Core Web Vitals, CDN/OG crawler compatibility, cache/version/expiry, rights revocation, no autoplay/heavy WebGL by default.
Gate: full route-to-component acceptance on homepage, matches, standings, match-details (every tab), news, previews/social and mobile, with screenshot review and controlled staging, alongside editorial/AdSense compliance.

### M9 — games, community, VIP enhancement
- [ ] Preserve existing prediction engines and documented How-to-Play requirements.
- [ ] Expose transparent rule progress; qualify rewards correctly; protect admin operations.
Gate: score reconciliation and eligibility tests passing.

### M75 — guest fan-rating completion and CI source-repair milestone
- [x] Recover successful GitHub isolated verification and Vinext build on `eb228e89` after identifying actual failures in prior M74 source/test contracts, restoring TypeScript-safe editorial rights and visitor-cookie logic. See `docs/audit/handoffs/M75-V2-ROUNDUP-CI-AND-ANONYMOUS-RATINGS.md`.
- [x] Replace active match-detail Player Ratings external Worker URL with a **disabled-by-default, PostgreSQL-only and account-free** Media feature (migration 0048, visitor cookie, Turnstile, reader totals, duplicate-per-player vote constraint, private vote-state reader).
- [ ] Latest-head verification: run test:engine/typecheck/Vinext and protected Cloudflare staging after M75, including SQL acceptance and role denial. Source commit alone does not mean ready.
- [ ] Audit all remaining runtime external Worker calls; no active D1 in V2. Keep existing legacy files for reference and preserve legitimate media data rewriting.
- [ ] Complete full M74 visual all-tabs/Media pages and branded social templates before release.
Gate: verified match/prediction/rights parity and owner-approved staging cutover; no production activation by a documentation or source commit.

### M10 — AdSense/compliance/security/performance
- [ ] Audit publisher restrictions against actual VIP/prize mechanics (not text-only concealment).
- [ ] Audit rate limiting, bot protection, authz, secrets, provenance, accessibility, Core Web Vitals, CDN cache and DB loads.
Gate: policy/legal reviews where required and security/quality thresholds met.

### M11 — staging, rollout and final Git-history decision
- [ ] Check release smoke, disaster recovery, backups, cutover, monitoring and incident runbooks.
- [ ] Production approval, then staged rollout on Cloudflare.
- [ ] Only AFTER success decide whether history reset/new private source snapshot is warranted. No history rewrite while work is in flight.
Gate: explicit production go/no-go.

## Every milestone must leave an agent handoff
Write `docs/audit/handoffs/MXX.md` with:
1. Scope and objective
2. Baseline commit and working branch/head
3. Source files inspected and evidence (exact path/function/line where possible)
4. What was changed (commit/PR) and what was NOT changed
5. Features/behaviors preserved, tests run, commands/results
6. DB schema objects and migrations involved (metadata only)
7. Risks/blockers/security notes, unresolved questions
8. Rollback steps, staging verification
9. Next agent's exact first actions and acceptance criteria
10. Status: INVENTORIED / VERIFIED SOURCE / DB VERIFIED / RUNTIME VERIFIED

## Early source-backed findings (2026-10-30)
- `package.json`: Next.js 14.2.35, React 18.3.1, Supabase client/SSR, and `@cloudflare/next-on-pages` deployed as legacy Pages approach.
- `app/lib/matchService.ts`: football-data.org v4 ingestion, league map and status conversion; `getExternalData` supplements match data from ESPN.
- `app/lib/espn.ts`: ESPN scoreboard and event summary helpers.
- `app/api/sync-fd/route.ts`: football-data.org fixture synchronization and ESPN fallback for league standings; updates Supabase `matches` and `standings`.
- `app/api/matchmaker/route.ts`: canonical name aliases, fuzzy ESPN-to-DB matching, ESPN ID assignment; safeguard against duplicate assignment in same run.
- `app/api/live/route.ts`: ESPN live update route; uses module-local `Map` called `kvCache` (NOT persistent Cloudflare KV). Must evaluate correctness across Worker isolates, concurrency and retries.
- `app/api/settle/route.ts`: calls Postgres RPC `settle_match_points`, then marks `matches.points_distributed`; inspect RPC for atomicity and idempotency before altering.
- `app/page.tsx`: existing editorial homepage blends news, highlights, fixtures, leaderboard/competition entry points and legacy ad integration.
- `app/how-to-play/page.tsx`: daily first-five limit, outcome=3, exact score=10, monthly VIP qualification, campaign rules; requires comparison with actual SQL settlement engine.
- `.github/workflows/allInOne.yml`: GitHub scheduled generation for AI pro slips, morning preview, matchday roundups; review runtime/credentials and potential duplicated schedule at 08:00 UTC.
These are verified file reads but NOT yet a complete file-by-file code audit.

## Provider precedence — user-confirmed on 2026-10-30
- **ESPN is authoritative for LIVE scores, match status/clock and rich events when successfully matched.**
- **football-data.org is used when ESPN matchmaker cannot match/synchronize the fixture, and to verify final-time (FT) scores.** Preserve existing scheduled fixture/bootstrap and standings workflows; they must not override ESPN's in-progress coverage.
- Do not reinterpret multi-provider support as equal-priority parallel live providers, or claim present ID collisions without evidence.
- M1/M2 acceptance: source provenance, stable internal `matches.id`, ESPN ID linkage/matchmaker, unmatched fallback, final-score reconciliation, ESPN cup import, retries, conflicts, anti-regression, and DB tests. See `docs/audit/SPORTS-001-fixtures-standings-schedules.md`.

## Provider ingestion/live separation — user clarification 2026-10-30
- Main **fixture and competition ingestion**: football-data.org for everything in its accessible free tier; ESPN fills unsupported league/tournament/fixture coverage. Keep both operational sync jobs.
- ESPN is the preferred **fast LIVE** provider when matchmaker successfully links a fixture (regardless of fixture origin), and powers ESPN-added cup coverage.
- football-data.org's typically 5–15-minute-lag live data remains available for matches without a working ESPN mapping; it also checks/reconciles FT scores. This lag is user-reported, not measured by this audit.
- Never overwrite ESPN-linked live status with slower FD live updates under current code; owner must decide temporary ESPN outage behavior before changing.
- Regression gates must include FD-origin fixture + ESPN enrich, FD-only unmatched slower live, ESPN-only competition import, FT checking, missing/late result, repeat event and provider provenance.

## Conditional LIVE failover decision — user-approved (2026-10-30)
- For ESPN-matched fixtures, enable FD delayed LIVE fallback **only after a verifiable ESPN upstream degradation**; never treat a stalled score, missing worker poll, Cloudflare/network/DB fault, matcher failure, or our own throttling as an ESPN outage.
- Preserve ESPN as preferred fast live feed and reestablish it on validated recovery; FD must not supersede fresher ESPN updates or reopen FT matches.
- Provisional code guard: >=3 verified upstream failures and >=180 seconds of independently verified degradation, with healthy local pipeline/link and fresh alternative observation. **Thresholds not user-approved and require real poll telemetry/tuning.**
- New standalone `lib/match-source-policy.cjs` guard + tests; not connected to routes. Full specification `docs/audit/SPORTS-002-verified-provider-failover.md`.
- Staging gate: outage classification tests (ESPN issue vs Cloudflare scheduler/worker/DB/egress/rate limiting), authentic source timestamps, switching/fencing, live-update dedupe, recovered ESPN reentry, social/settlement safety.

## External Worker consolidation — user-provided topology (2026-10-30)
- Owner disclosed additional external Cloudflare Workers: (1) fast frontend ESPN summary proxy + MOTM D1 votes on live-api.factsport.com, (2) D1 match chat on chat-api.factsport.com, (3) five-minute scheduled FD-sync/settler Worker; separate cron-job.org invokes /api/live every minute for database/background updates. This frontend proxy distinction is essential: **3-second front-end polling does not depend on 1-minute DB cron**.
- Consolidation target: one centrally managed vinext Workers deployment with modular same-origin fast live GET (edge cached 3s), chat, MOTM, and internal scheduled dispatcher; Mkety Core PostgreSQL for data with optional measured special-purpose bindings. Preserve media UX, don't force every live viewer through DB or treat DB-cron delay as ESPN failure.
- Scheduled FT correction must complete/validate before idempotent point settlement: present 2-second overlap in old Worker is no guaranteed dependency. No ?key= public privileged calls.
- M2/M4 requirements: identify external D1 schema, cron configurations and all cross-origin URL consumers; independently verify live cache, chat vote/session identity, provider quota, abuse prevention, and ESPN outage classification.
- **Security:** supplied external Worker contained hardcoded CRON_KEY fallback; do not reproduce; rotate/retire key in safe maintenance change before cutover. Chat POST trusts client user ID and MOTM POST lacks authoritative one-vote-per-user checks. Central auth and anti-spam required.
- Detailed source-backed migration map: `docs/audit/WORKERS-001-external-workers-and-consolidation.md`.

## Azure low-cost + replaceable adapters (2026-10-31)
- Owner asks minimum-cost managed Azure PostgreSQL initially, Azure Logic Apps for automations, Mkety AI for AI output, **without provider lock-in**. The existing Cloudflare/vinext frontend/live remains the primary web platform; one centrally managed system and replaceable infrastructure integrations.
- Research supports Azure PostgreSQL Flexible Server B1ms/32GiB as smallest practical managed starter, subject to measured load, Azure region/currency quote and billing approval. Logic Apps Consumption initially for occasional workflows; evaluate one-minute job economics before assigning high-frequency jobs there. Do not infer near-zero monthly cost.
- Domain ports committed in `lib/ports/contracts.ts`: MatchRepository, JobRunner, JobScheduler, AiProvider, MediaStore. Contract only, not wired to existing application. `docs/audit/CLOUD-001-azure-cost-and-adapters.md` details inventory, pricing caveats, security, cutover/rollback.
- GitHub dev branch only: Azure subscription/creds absent; no billable resources were created; no production data migrated.
- New M3/M4 gates: DB portability tests to Azure PostgreSQL and Mkety Core PostgreSQL, versioned migrations, scheduler interchangeability, Mkety AI adapter protocol, central idempotent job dispatcher and secrets/backup budget.

## Earlier provider refinement — 2026-10-31

- Preserve Facebook and Telegram as direct API integrations. Later Media release and route decisions are recorded in M107, M119 and the current release status above.
- This dated note is historical; use the current release sequence and newer handoffs for present acceptance and production state.

## M109 — Media invitation to the free-play experience (2026-11-30)

- Added a free-only invitation on `/matches`, gated to the exact production Media host and exact configured Predict host. The route is already excluded from AdSense eligibility; homepage and news/article routes that may carry ads do not receive the invitation.
- Added a private-host-only, noindex free-play landing, rules and privacy pages. Submission consent now points to these notices and stores a new rules version. The private Predict homepage shortcut routes through the free-play explanation.
- Google publisher rules include links as page content, so `nofollow` and a separate host do not guarantee AdSense eligibility. This is a scoped product entry point, not an approval claim. No ads were enabled.
- Anonymous submission API/database feature flag, migration/runtime acceptance, precise published privacy contact/retention details, and publisher/legal review remain gates. No production operation occurred.
- Exact M109 head passed isolated verification run `46386633144`; the following M110 head passed regression/TypeScript, native Worker build and protected staging deploy/deny-by-default runs `46387194290`, `46387194429`, and `46387194454`. These do not complete browser free-play acceptance or publisher approval. Source and rollback details are recorded in `docs/audit/handoffs/M109-MEDIA-TO-FREE-PLAY-INVITATION.md`.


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


## M120 — Remove betting promo from public Live Center (2026-12-02)

- Source audit found `LiveMediaClient` still mounted `BettingPromo`, even though `/live` is an indexable public Media route and the affiliate settings API is private-host gated. Removed the promo import/mount so betting promotions remain out of the Live Center even if private settings change later.
- Extended the existing AdSense/public-monetization source scan to inspect `app/components/LiveMediaClient.tsx`, closing the gap where it checked `app/live/page.tsx` but not the nested client UI.
- Local checks passed after the fix: engine suite 314/314, TypeScript, lint (warnings only), and native Cloudflare build. Exact-head isolated verification [46854034151](https://github.com/MketyDigital/Factsport/actions/runs/46854034151), native build [46854034023](https://github.com/MketyDigital/Factsport/actions/runs/46854034023), and protected staging/read-only DB preflight plus browser/accessibility capture [46854034200](https://github.com/MketyDigital/Factsport/actions/runs/46854034200) passed.
- This closes one public AdSense-surface defect only. It does not establish publisher approval, full content/rights acceptance, or production cutover readiness. No production system was changed. Handoff: `docs/audit/handoffs/M120-LIVE-CENTER-ADSENSE-BOUNDARY.md`.


## M121 — Accessible match-detail tabs (2026-12-02)

- The match-detail Chat, Stats & XI, and live Table controls now use the ARIA tabs pattern with selected state, linked tab panels, roving focus, and Left/Right/Home/End keyboard navigation. The Table control remains available only before the post-match cutoff; if it disappears while selected, the content immediately falls back to Stats. The current database match status is used when live status is not yet available.
- Added source regression assertions. Local engine suite passed 315/315, TypeScript passed, ESLint exited 0 with existing warnings, and `npm run build:vinext` completed. Build artifacts were removed after verification.
- This is a focused M74-E match-center accessibility improvement. Protected staging covered 36 page/viewport captures with zero serious axe findings, but targeted tab keyboard/focus/screen-reader review and broad provider data acceptance remain open. No production deployment or database, route, rights, or monetization configuration changed. Handoff: `docs/audit/handoffs/M121-MATCH-DETAIL-TAB-ACCESSIBILITY.md`.


## M122 — Fail closed on legacy homepage standings (2026-12-02)

- The homepage mini standings previously used the legacy Supabase client whenever `FACTSPORT_COMPETITIONS_BACKEND` was not `postgres`, including a non-development deployment where the V2 reader was not yet enabled. It now returns no standings in non-development unless the V2 PostgreSQL reader is selected. Supabase remains a dynamic, local-development-only fallback.
- Added a regression assertion for the production guard and lazy legacy import. Local engine tests passed 315/315, TypeScript and lint exited successfully (existing lint warnings), and Vinext build completed. Exact head `d20a5a5080aeeab80b9af0aa1df154b0403dee66` passed isolated verification [46976152820](https://github.com/MketyDigital/Factsport/actions/runs/46976152820) and native Cloudflare build [46976152836](https://github.com/MketyDigital/Factsport/actions/runs/46976152836). Protected staging [46976152848](https://github.com/MketyDigital/Factsport/actions/runs/46976152848) deployed and passed the DB preflight/initial routes but failed its protected newsroom search query with HTTP 404; it did not finish browser capture. This closes a public Media data-boundary gap, but the competition flag/runtime and staging search smoke remain acceptance items. No production data/configuration was changed. Handoff: `docs/audit/handoffs/M122-HOMEPAGE-STANDINGS-FAIL-CLOSED.md`.


## M123 — Public RSS V2 editorial boundary (2026-12-02)

- Replaced public RSS's all-environment legacy Supabase `news.select('*')` path with the published/rights-filtered PostgreSQL editorial view when its explicit backend flag is enabled. Non-development deployments now return 503 rather than silently falling back to legacy; local development keeps a narrow, dynamically imported fallback.
- XML values are escaped; descriptions are bounded plain text from approved editorial content; entries with invalid dates or missing slugs are omitted. Added source regression tests. Focused tests passed 13/13, full engine 317/317, TypeScript and lint exited successfully (existing warnings), and Vinext build completed. Exact head `8ac5823e94633d59a1faabc0d9ceddabea530446` passed isolated verification [46977219459](https://github.com/MketyDigital/Factsport/actions/runs/46977219459), native Cloudflare build [46977219617](https://github.com/MketyDigital/Factsport/actions/runs/46977219617), and protected staging [46977219506](https://github.com/MketyDigital/Factsport/actions/runs/46977219506). The follow-on staging workflow revision `972b40970df5c6945d200251c2b24eb2e9a1901d` verified `/feed.xml` returns HTTP 200 with `application/rss+xml` and an RSS 2.0 root; its complete staging/browser capture also passed, covering `/search?q=football`, 36 page/viewport captures and zero serious axe findings. The one transient search 404 on the parent run was cleared on this later exact head. No production database or settings were changed. Handoff: `docs/audit/handoffs/M123-PUBLIC-RSS-V2-READ-PATH.md`.


## M124 — Keep public RSS on the canonical Media host (2026-12-02)

- The RSS route now returns 404 for non-canonical production hosts so the Media feed is not served from `predict.factsport.com` or arbitrary hostnames. Local development and the protected staging environment retain access for development and acceptance checks. The explicit editorial backend and XML protections from M123 remain in force.
- Added regression coverage for the host boundary. Focused RSS tests (3/3), full engine suite (318/318), TypeScript, lint (exit 0 with existing warnings), and Vinext build passed locally. Exact head `838b46ec12634617193b8897e2fb4af9aaaec62a` passed isolated verification [46979527787](https://github.com/MketyDigital/Factsport/actions/runs/46979527787), native Cloudflare build [46979527767](https://github.com/MketyDigital/Factsport/actions/runs/46979527767), and protected staging [46979527895](https://github.com/MketyDigital/Factsport/actions/runs/46979527895). Staging passed the read-only database preflight and `/feed.xml` RSS 2.0 response check, then captured 36 page/viewport states with zero serious axe findings. Review artifact: [screenshots and findings](https://github.com/MketyDigital/Factsport/actions/runs/46979527895/artifacts/15658888083). This is host isolation and staging evidence only, not production feed activation or Media cutover approval. No production routing/configuration changed. Handoff: `docs/audit/handoffs/M124-RSS-CANONICAL-HOST.md`.

## M125 — Fail safe on stale scheduled match status (2026-12-02)

- Visual inspection of protected staging found a 6 Nov fixture still marked `PRE_MATCH` on the 2 Dec run. Automated accessibility and layout checks had not detected this data-freshness issue.
- Added a shared six-hour grace check for scheduled-like match states. Overdue scheduled fixtures now show **Status unconfirmed**, are excluded from upcoming-lineup previews, and cannot unlock direct player content by elapsed kickoff alone. No score, completion, or provider status is inferred.
- Focused checks passed 5/5, full engine suite 320/320, TypeScript, lint (warnings only), and Vinext build. Exact head `baaaffe4b396071379e5373c8ff8191472e31755` passed isolated verification [46982675138](https://github.com/MketyDigital/Factsport/actions/runs/46982675138), native Cloudflare build [46982675246](https://github.com/MketyDigital/Factsport/actions/runs/46982675246), and protected staging [46982675013](https://github.com/MketyDigital/Factsport/actions/runs/46982675013). Staging captured 36 states with zero serious axe findings; the old fixture displayed **STATUS UNCONFIRMED** in the manually reviewed 320px capture. This does not close representative provider freshness, cache/load, rights, identity, full responsive/accessibility/performance/crawler acceptance, AdSense/legal/consent, V2 recovery, or route isolation/rollback gates. No production data or routing changed. Review artifact: [staging screenshots and findings](https://github.com/MketyDigital/Factsport/actions/runs/46982675013/artifacts/15660068337). Handoff: `docs/audit/handoffs/M125-STALE-SCHEDULED-MATCH-STATUS.md`.

## M126 — Core Media page heading landmarks (2026-12-02)

- M125 staging audit metadata also showed no primary heading on the Media homepage or match detail, despite zero serious axe findings. Added descriptive accessible headings without changing visual layout and made the staging audit fail if either core route lacks an `<h1>`.
- Focused tests, full engine suite (322/322), TypeScript, lint (warnings only), and Vinext build passed locally. Exact head `23936192bed1f307f8b872e6564c26072f36be42` passed isolated verification [46984763223](https://github.com/MketyDigital/Factsport/actions/runs/46984763223), native Cloudflare build [46984763159](https://github.com/MketyDigital/Factsport/actions/runs/46984763159), and protected staging [46984763133](https://github.com/MketyDigital/Factsport/actions/runs/46984763133). Staging verified both named headings at 320/375/768/1440px; all eight core-route checks returned 200, with no runtime errors or overflow. Full capture: 36 states, zero serious axe findings. Artifact: [staging screenshots and findings](https://github.com/MketyDigital/Factsport/actions/runs/46984763133/artifacts/15662286199). This improves semantic accessibility but does not replace manual screen-reader review or close other M119 production gates. No production change. Handoff: `docs/audit/handoffs/M126-MEDIA-PAGE-PRIMARY-HEADINGS.md`.

## M127 — Match Stats and Starting XI keyboard access (2026-12-03)

- The nested Match Stats / Starting XI controls were plain buttons without tab semantics. They now expose selected state, roving focus, labelled panels and Left/Right/Home/End keyboard behavior. The lineup entrance animation is disabled for reduced-motion users.
- Protected staging visual audit now exercises these keys at mobile and desktop widths and fails when focus and selected state disagree. Local full engine suite passed 324/324; TypeScript, lint and Vinext build passed. Exact-head isolated verification and native Cloudflare build passed; the first protected staging browser audit exposed an ArrowRight wrap defect, corrected in M128 and awaiting a fresh exact-head run. This advances M74-A/E and does not close manual screen-reader, provider, rights, performance, crawler or production acceptance. No production change. Vercel is excluded from Factsport deployment/readiness. Handoff: `docs/audit/handoffs/M127-MATCH-STAT-LINEUP-KEYBOARD.md`.

## M128 — Match browsing tabs and keyboard wrap correction (2026-12-03)
- Fixed the M127 edge case: Left/Right now wrap in both directions between Match Stats and Starting XI; Home/End select the first/last tab. Added accessible tab semantics, labelled panels, roving tab stop and visible focus for Fixtures/Results on league and team match browsing.
- The protected staging audit now exercises Fixtures/Results keys on `/matches?team=Arsenal` at 375px and 1440px in addition to the nested match-detail tabs. Focused regressions and the full exact-head verification/build/staging run are required before marking this interaction pass complete.
- Two exact-head staging deployments completed, but both browser audits stopped when `/matches?team=Arsenal` returned HTTP 500 before reaching the keyboard checks. An explicit `text[]` cast did not resolve the failure, so its cause remains unconfirmed. The latest source change lets the supplementary historical form lookup fail soft and preserves the primary match list; the route still needs a new exact-head staging result. This is M74-A/B/E source progress, not acceptance. It does not close manual screen-reader review, route-wide visual/CWV/crawler acceptance, provider freshness/coverage, rights, owner AdSense/legal/consent review, database recovery or route rollback. No production change. Vercel remains outside Factsport. Handoff: `docs/audit/handoffs/M128-MATCH-BROWSING-KEYBOARD.md`.

## M129 — Team-filtered match query diagnosis (2026-12-04)
- Protected staging's read-only runtime probe isolated the `/matches?team=Arsenal` HTTP 500 to `team_matches_window_query`; the match-detail and general match-list probes passed. The error had no PostgreSQL SQLSTATE, and the earlier explicit `text[]` cast did not resolve it.
- Replaced `ILIKE ANY` array binding with individually bound, validated alias predicates. Exact head `148fd2e85b42336cf0cadebf5574a2d197cbefde` passed isolated verification and native Cloudflare build. Protected staging confirmed the query and optional form read (10 matches, 0 form entries); `/matches?team=Arsenal` returned 200 and keyboard checks passed at 375px and 1440px. Its visual audit then found low contrast in the team date headers and an unnamed clear-filter icon link. No production service or route changed.

## M130 — Team match filter accessibility findings (2026-12-04)
- Increased team date header contrast and gave the clear-filter link an accessible name while hiding its decorative X from assistive technology. Added source regression assertions. Focused tests (12/12) and TypeScript passed locally. Exact head `292cb8304c4ff60ef43b22bef7cba589bbdf01ac` passed isolated verification and native Cloudflare build; its staging retry stopped before the browser audit at 375px because the client tablist had not yet appeared after the fixed wait. No production change.

## M131 — Wait for team tab hydration in staging audit (2026-12-04)
- The M130 exact-head browser audit stopped at 375px because the team Fixtures/Results tablist was not yet present after a fixed 900ms delay. The 320px capture showed the controls, and earlier staging had passed the same 375px keyboard path, pointing to a client-hydration race in the audit.
- The audit now waits up to five seconds for the named team tablist and scopes its keyboard controls to that list. Exact head `59dd23944ea041f3faeb969e0516720c2090a349` passed isolated verification, native Cloudflare build and protected staging `47368028368`. The audit captured 40 page/viewport states with zero serious axe findings; team-filter and match-detail keyboard checks passed at 375px and 1440px. Team-filtered staging query returned 10 matches; form data was empty. No production change.

## M132 — Protected sports data freshness inventory (2026-12-04)
- Added a read-only, aggregate-only staging probe for total matches, distinct competitions/providers, live/finished counts, source update recency, overdue scheduled fixtures and match-date bounds. It returns no match rows and is included in sanitized staging diagnostics.
- Focused regression coverage is added. Exact-head protected staging `47370143362` passed, along with isolated verification `47370143331` and the native Cloudflare build `47370143092`. The sample reported 344 matches, 6 competitions, 1 provider, 154 source updates within six hours, 190 source updates older than 24 hours, 190 overdue scheduled rows, 0 recognized live/finished rows, and a newest source update 41 minutes old. It also showed only 96 current standings rows and 60 player-stat rows, last updated 2026-11-26. The browser audit covered 40 page/viewport states with zero serious axe findings. These are staging-only observations; no data or production configuration changed.

## M133 — Explain staging sports-data concentration
- Extend the protected aggregate-only probe with grouped status and competition counts. Do not return match rows or change provider data while diagnosing.
- Use the exact-head staging result to trace the stored status values and the single active provider against the existing schedule/ESPN ingestion paths. Decide the smallest safe, staging-only reconciliation needed to prove fixtures, live updates and final scores; keep production writers and schedules untouched.
- Exit evidence: representative competitions, valid scheduled/live/finished lifecycle coverage, current provider timestamps, and a repeatable ingest-to-read path. Current sample fails this gate.

## M134 — ESPN candidate preview and provider-scope clarification (2026-12-04)
- A read-only preview scanned 48 near-term staging fixtures and 48 ESPN events, returning 20 unique candidates, no ambiguous candidates and 28 events without a candidate. No IDs were written. The user clarified that this small staging sample is diagnostic only; the product target remains automated fetching from both sources, conservative matching and correctly synchronized live data through Logic Apps where appropriate.
- The candidate report is not an ingestion acceptance result. See `docs/audit/handoffs/M134-ESPN-RECONCILIATION-CANDIDATES.md` and the legacy source comparison in M135.

## M135 — Audit actual legacy `main` dual-source behavior (2026-12-04)
- Read the actual `main` scripts, workflows, matchmaker, FD verification, ESPN live updater, fast browser reader and match-detail merger. Documented fixture/source precedence, legacy live polling, final verification and hazards in `docs/audit/handoffs/M135-LEGACY-MAIN-DUAL-SOURCE-PARITY.md`.
- The V2 fast reader retains the 3-second live, 60-second scheduled and 1-hour finished cache behavior. V2 staging still lacked a live writer and the Logic App was design-only.

## M136 — Protected ESPN writer and Logic Apps orchestration source (2026-12-04)
- Added a separate no-Cron ESPN writer with exact-match one-to-one linking, linked score/status/detail updates, final-score review behavior and a dry-run default. The temporary protected staging deployment ran but failed its protected request with Cloudflare 1101 after initial 1042 propagation responses; cleanup succeeded and no database writes occurred.
- The schedule backfill race was traced to two concurrent workflows rotating the same bearer token. A shared concurrency group prevents mid-run invalidation. The rerun reached nine football-data.org codes: PD 30, BL1 26, SA 29, FL1 17, CL 18, EC/WC/CLI zero eligible within the 21-day window. AFCON returned provider HTTP 400 and was removed from FD requests pending confirmation; ESPN-only AFCON fixture insertion remains required.
- The disabled Logic Apps template now includes minute-level ESPN sync, twice-daily FD schedule refresh and standings/scorers snapshot refresh. Both existing Cloudflare schedule and competition snapshot Crons must be retired before activation. Bearer inputs and HTTP inputs/outputs are secure.
- Local regression suite passed 338/338 and isolated verification passed on exact head `b2eee33bf1db510529094f4fce0ad0cb4b09e01f`. The ESPN writer dry run, ESPN-only tournament imports, FD unmatched live fallback/final verification, Logic Apps runtime execution, single-owner scheduler transition and full Media release acceptance remain open. See `docs/audit/handoffs/M136-ESPN-LIVE-SYNC-WRITER-AND-LOGIC-APPS.md`.


## M177 — Media Free-tier guard and staging status (2026-12-09)

The latest exact head [`6fb102ecd5b77215406542f132c1def6ad252024`](https://github.com/MketyDigital/Factsport/commit/6fb102ecd5b77215406542f132c1def6ad252024) passed isolated verification [`48380775085`](https://github.com/MketyDigital/Factsport/actions/runs/48380775085) and protected app staging [`48380775092`](https://github.com/MketyDigital/Factsport/actions/runs/48380775092). Staging passed protected routes, match/news data, RSS, search, all five 1200×630 share-card cases, and the provider-neutral About assertion. The browser visual/accessibility audit captured 44 page/viewports with zero serious axe findings. Earlier on parent head `546808bf498b82f73df99350a155225f21684b49`, the read-only ESPN match preview [`48379439754`](https://github.com/MketyDigital/Factsport/actions/runs/48379439754) found six unique candidates, zero ambiguous matches, and zero writes; the live-writer dry run [`48379439858`](https://github.com/MketyDigital/Factsport/actions/runs/48379439858) proposed those six links with no score/status/detail updates. The ESPN-only cup preview [`48379439714`](https://github.com/MketyDigital/Factsport/actions/runs/48379439714) checked all 18 feeds in dry-run mode without writes. These results do not establish full source freshness or completed live-to-final transitions. Free-tier calls remain designed at no more than eight per rolling minute across the 12 allowed competitions, below the provider's 10/minute ceiling. At the owner's request, provider names remain out of visitor-facing copy pending direct provider confirmation; published terms require visible attribution, so public production cutover remains blocked until the provider confirms an exception or the credit is restored. No production routes or DNS changed; the Azure live poller remained disabled.

The Football-data integration is limited to the Free 12 competition codes and excludes paid scorer data. Results, schedules, and standings share one serial Logic App with provider retries disabled and 8-second spacing after success/failure/timeout; the designed peak is at most eight calls per rolling minute, under the Free-tier 10/minute limit. The Logic App stays disabled by default; do not enable it until the legacy schedule is retired. See `docs/audit/handoffs/M177-MEDIA-FREE-TIER-AND-STAGING-DIAGNOSIS.md`.
- **Staging data freshness gate (2026-12-09):** the read-only post-stage DB preflight found 354 matches but only 6 populated competitions out of the 12-code Free-tier allowlist; 13 source updates were within 6 hours and 336 were older than 24 hours. There were 221 overdue scheduled fixtures, all Football-data rows with no ESPN link (zero overdue ESPN-linked rows); 180 were older than 7 days. `source_updated_at` is not a poll-receipt timestamp, so Logic App run/action receipts must be checked before attributing this to a failed poll. The green app/browser staging run does not clear data freshness or competition coverage.

## M178 — Restore visible sports-data attribution (2026-12-10)

- Restored the exact visible wording `Football data provided by the Football-Data.org API.` in the public About page, as requested. The protected staging visual audit now requires the attribution in rendered About-page text, and the source regression suite covers the page copy.
- This supersedes the 2026-12-09 provider-neutral display decision recorded under M177. The exact-head protected staging browser audit later confirmed the restored text in rendered /about (M179/M180). Data freshness/coverage, representative live-to-final lifecycle, remaining parity and AdSense/rights review remain open.


## M179 — Fix live-page contrast and verify consolidated staging (2026-12-10)

- Changed the next-broadcast date emphasis on the /live page from text-red-500 to text-red-400 after axe measured 4.33:1 on #162033 at 320px and 1440px (minimum 4.5:1); added a source regression assertion.
- Exact-head isolated verification 48489268984, native Cloudflare build 48489269009, and protected staging 48489269038 passed on commit 5fdc72c6e24ab4b6a040f79f103eeb0432e0e2c7. The browser audit captured all 44 route/viewport cases, found zero serious axe violations, and confirmed the exact football-data attribution on the rendered About page. Protected-route denial, database readers, app regression suite, TypeScript and native Worker build also passed.
- The staged visitor attribution gate is verified. This does not close the source-data freshness/linkage, live-room polling, provider lifecycle, full legacy parity, rights/AdSense/consent, restore/rollback or production cutover gates. No production route or DNS changed.

## M180 — Staging data, free-tier controls, and remaining Media gates (2026-12-10)

- The protected staging preflight on exact head 5fdc72c6e24ab4b6a040f79f103eeb0432e0e2c7 reports 354 matches, six populated competitions out of the 12-code Free-tier allowlist, one provider, zero live rows, 30 finished rows, four match-row source updates within six hours, 336 older than 24 hours, and 227 overdue scheduled rows. All 227 overdue rows are unlinked Football-data rows; zero are ESPN-linked. The newest source_updated_at was five seconds old, but that field records a match-row content write, not a provider-poll receipt.
- The owner reports that the staging Logic App is running. Its active Azure run/action receipts have not been inspected here. The checked-in template is serial (one run at a time), disables HTTP retries, marks HTTP inputs/outputs secure, spaces provider calls, and allows only the 12 Free-tier codes; the source design caps calls at eight per rolling minute, below the 10/minute plan limit. Verify active run/action receipts before attributing database freshness to the Logic App.
- The protected app/browser workflow did not prove an active ESPN room: the read-only probe had zero live rows. Azure live-room primary is disabled by default and still needs activation, ingest, 90-second Cloudflare fallback, Azure recovery, and measured request/cost checks with a real linked live fixture.
- Media frontend/source smoke is green, but production cutover remains gated on fresh multi-competition coverage, ESPN linkage and scheduled/live/HT/FT evidence; working, rights-cleared studio/radio/audio/video/player sources; AI/provider/editorial validation; social authorization/delivery receipts; public crawler/OG behavior; AdSense/legal/consent review; owner identity/RBAC; database restore and rollback rehearsal; and explicit production release evidence. Prediction and TV remain sequenced after Media.
