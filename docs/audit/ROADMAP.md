

# Factsport modernization — master roadmap
Status: V2 refactor active; full clean-start database migration chain applied to factsport_v2 on 2026-11-18; broader Media/Prediction acceptance and production remain open | Repository: MketyDigital/Factsport | Branch: refactor/factsport-v2
Updated: 2026-12-03

## Current release order and status — 2026-12-03

- Current owner-directed sequence is **Media completion and cutover → Factsport TV completion and cutover → Prediction completion and cutover**. This supersedes the concurrent workstream direction in M93 and the older ordering in M78. Factsport TV becomes the active delivery focus only after Media cutover; Prediction work resumes only after TV cutover. Keep the current Prediction service and host behavior through both earlier releases.
- The current free-play Prediction service and `predict.factsport.com` must remain operational and unchanged during Media and TV releases. Do not add Prediction UI/API or monetization to the public Media surface. Prediction work resumes after TV cutover.
- The current Media source head is `5d189cf16c861d941be2504355f45d49898203da`. M127 added keyboard access for Match Stats / Starting XI; exact-head isolated verification `47004925992` and native Cloudflare build `47004925815` passed. Protected staging `47004925871` deployed successfully but its browser audit found an ArrowRight wrap defect in the nested tabs. That defect is being corrected and must pass a new exact-head staging run. Vercel is not part of this system; Cloudflare is the deployment path.
- M118 is the latest staging acceptance checkpoint: 38 route/viewport states, zero serious axe findings, and inspected 320px/1440px `/matches` captures without horizontal overflow. Staging exposed only one fixture, so competition coverage and provider freshness are still unaccepted.
- **Media is not cutover-ready.** Remaining release evidence includes representative provider data and freshness/cache/load behavior; real Entra callback and exact issuer/subject identity plus distinct author/reviewer/publisher acceptance; rights and public-content review; page-level keyboard/screen-reader/responsive/performance and crawler metadata checks; owner-confirmed AdSense status/policy/legal/consent; V2 database PITR restore; and route separation and rollback rehearsal. Passing build/staging checks do not substitute for these gates.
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

## Provider refinement — 2026-10-31
- Facebook and Telegram MUST remain direct API integrations. Third-party marketing …8620 tokens truncated…gs, Leagues, News and Highlights. The private Prediction hostname now selects a separate noindex `/` entry page before any Media homepage data query; its route links go to free fixtures as well as the existing private login/register pages. Regression coverage asserts these boundaries.
- **Final local checks:** `npm run test:engine` passed 295/295, `npm run typecheck` passed and `npm run build:vinext` passed. Exact-head GitHub or protected-staging acceptance and real mobile/desktop screenshot review remain open.
- Correction required by owner (2026-11-23): free anonymous Prediction is still required, hosted on `predict.factsport.com` with the central Predict account; do not remove AUTH-005 or its anonymous cookie/email/consent rules. M84 remains the guard that keeps prediction entry and API off the AdSense Media host. The TV deferral/order is superseded: build and track TV alongside Media and Prediction, including the human-reviewed YouTube/social publishing pipeline.
- Next: continue M74 frontend repositioning and provider/rights/restore gates; implement AUTH-005 free play on `predict.factsport.com`; start TV's offline Match Story and video distribution workflow in parallel. Preserve staged/go-no-go boundaries: the master V2 cutover stays blocked until Media, Predict and TV are all complete.
- No production Worker, DNS, database, Microsoft tenant, legacy service, schedule, AdSense or TV resource was changed.

## M93 — Predict host and concurrent TV delivery (2026-11-23)

- Owner clarified that the free prediction experience remains in scope, while all Prediction entry/actions belong on its own `predict.factsport.com` subdomain. The main `factsport.com` Media host must remain free of Prediction UI and API access to protect its distinct AdSense review surface.
- Reinstated AUTH-005 as active host-specific requirements: browse/play freely without registration; request email only after clicking Submit Prediction; optional unticked marketing consent; no anonymous prize entitlement. `/` on Predict now offers a free-prediction path into the fixture list as well as central account sign-in/registration. Match-detail submission is rendered only on the exact configured production subdomain; the Cloudflare staging Worker has a noindex `/predict-preview` entry for browser acceptance. The submission API retains the exact production-host gate and staging-only Workers hostname allowance. Media route stays prediction-free.
- TV is a required concurrent V2 workstream, not a post-cutover deferral. Its evidence-backed Match Story planner, social video package, private YouTube resumable-upload primitive, TikTok creator-inbox draft primitive, and protected read-only storyboard preview are implemented. YouTube uploads start private; TikTok requires explicit upload consent and creator completion. Both require server-held OAuth, cleared sources/assets and human approval. The renderer, durable outbox/studio, Meta/other-social dispatch, TikTok verified media origin and staging acceptance remain open. The master release tracker includes Media, Predict and TV, and cutover remains no-go until all gates plus rollback evidence pass.
- TV visual direction remains cinematic football media: animated 3D for explicitly illustrative match scenes, accurate 2D for data/lineups/overlays where geometry or source facts are limited. No fabricated play presented as real footage.
- Exact head `4fa2da66da00136297b2b000bc99b77c2b9cbd21` passed isolated verification [45218367133](https://github.com/MketyDigital/Factsport/actions/runs/45218367133), native Cloudflare build [45218367793](https://github.com/MketyDigital/Factsport/actions/runs/45218367793), and protected staging [45218368208](https://github.com/MketyDigital/Factsport/actions/runs/45218368208). Staging completed deny-by-default routes, Media/Entra readiness, the read-only Hyperdrive database preflight, public homepage/news/match journeys and share-card checks. The earlier one-shot preflight 404 did not recur; bounded retries and sanitized diagnostics are retained. …509 tokens truncated… event prose is copied.
- The workspace now shows final match options, creates the blocked draft, and refreshes the private episode inventory. Existing Entra registration is reused; active TV role membership is still required and the owner’s browser journey remains open.
- Exact-head isolated verification `1b83e87` passed [45321681478](https://github.com/MketyDigital/Factsport/actions/runs/45321681478); native build/protected staging are pending. The scoped Media/TV release still preserves the existing free Prediction host.


## M99 — evidence-linked narration draft editor (2026-11-24)

- Added a protected episode-detail API and a script-draft editor in the TV workspace. Narration blocks must cite verified facts from the frozen episode plan; text is bounded, optimistic-concurrency checked and audit logged.
- Saving narration keeps the episode rights-blocked and does not advance review status, clear rights, enqueue a render, generate audio, or post to any platform.
- Exact-head isolated verification `3c3b110` passed [45323117266](https://github.com/MketyDigital/Factsport/actions/runs/45323117266). Native build and protected staging preflight remain in progress; authenticated owner browser acceptance remains open.
- The existing free Prediction host remains outside this workstream.


## M100 — independent TV script review and storyboard draft (2026-11-24)

- Added a self-review-resistant editorial approval bound to the current script digest and episode revision. Script edits clear that approval and remove saved storyboard scenes.
- Added a persisted, protected storyboard draft: one source-linked 2D fact-card scene per approved narration block, with estimated timings and no external assets. The Studio displays scene text and fact references.
- This advances the episode from script draft into editorial planning only. It does not clear source or asset rights, advance status, create audio/video/render jobs, or publish. Rights evidence, real editor browser acceptance, 4-minute renderer/audio/caption QA, durable asset storage, channel OAuth, publisher journey and human-reviewed platform dispatch remain open.
- Exact source head `aa0a5e9` passed isolated verification [45324494210](https://github.com/MketyDigital/Factsport/actions/runs/45324494210), native build [45324494239](https://github.com/MketyDigital/Factsport/actions/runs/45324494239), and protected staging preflight [45324494220](https://github.com/MketyDigital/Factsport/actions/runs/45324494220). The free Prediction service and current production routing remain untouched.


## M101 — animated private storyboard preview (2026-11-24)

- Added a scene-by-scene private Studio preview for persisted, independently approved storyboards: animated broadcast framing, an abstract 2.5D pitch, source-linked fact cards, approximate timing, accessible scene selection and previous/next controls.
- The preview observes reduced-motion settings and labels the abstract visual as illustrative. It does not render or upload media, depict real match events, use player likenesses, or change rights/status.
- Exact source head `454c932` passed isolated verification [45342942972](https://github.com/MketyDigital/Factsport/actions/runs/45342942972), native build [45342942964](https://github.com/MketyDigital/Factsport/actions/runs/45342942964), and protected staging [45342943031](https://github.com/MketyDigital/Factsport/actions/runs/45342943031). TV acceptance still needs the real Entra editor browser journey, rights, production renderer/audio/caption QA, durable private assets, OAuth and human-reviewed social publication. The free Prediction subdomain and production routes are unchanged.


## M102 — visible fact provenance in TV scene preview (2026-11-24)

- Added the underlying source and observation time to each fact card in the private TV storyboard preview and scene list, keeping evidence visible during editorial review.
- Exact head `3f0d6c6` passed isolated verification [45343476559](https://github.com/MketyDigital/Factsport/actions/runs/45343476559), native build [45343476547](https://github.com/MketyDigital/Factsport/actions/runs/45343476547), and protected staging [45343476525](https://github.com/MketyDigital/Factsport/actions/runs/45343476525). No rights, status, rendering, OAuth or publication gate changed. Prediction routing remains unchanged.


## M103 — private 3D model asset intake (2026-11-24)

- Added a reusable, private model library and episode links, with protected upload/list/download endpoints. The Studio accepts self-contained GLB 2.0 stadium, generic-player and football assets up to 32 MiB, rejects external file references, and records a SHA-256 digest plus submitted source/license details.
- All submissions stay `pending`; owner-entered “free to use” wording is not treated as rights evidence. No model is used by the renderer or publisher until an authorized rights review clears it.
- Staging migration 0053 is applied to isolated `factsport_v2`; guarded ledger run [45353663369](https://github.com/MketyDigital/Factsport/actions/runs/45353663369) reports versions 0–53 across 54 migrations, and disposable PostgreSQL migration verification [45353666408](https://github.com/MketyDigital/Factsport/actions/runs/45353666408) passed. Exact code head `cb2d13a` passed verification [45354250796](https://github.com/MketyDigital/Factsport/actions/runs/45354250796), build [45354250921](https://github.com/MketyDigital/Factsport/actions/runs/45354250921) and staging [45354251013](https://github.com/MketyDigital/Factsport/actions/runs/45354251013).
- For generic, non-identifiable 3D players/animation, candidate sources are Quaternius [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) and [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html); both official pages mark the packs CC0 and describe commercial use. Keep the package's license file with provenance and avoid real player likenesses.
- The stadium model itself is still needed from the owner; its upload and exact source/license review remain open. Upload limit is 32 MiB, so optimize/export larger source files as self-contained GLB or add multipart upload.

## M104 — independent 3D asset rights review (2026-11-24)

- Added a `rights_admin`-protected model review API and Studio decision form. Only a media admin can clear, restrict or revoke a model; the uploader cannot review their own asset.
- A clear decision requires a license name, source/license evidence URL and written review note. Evidence is recorded with the reviewer and timestamp and audited; the API does not fetch or attest to external URLs. Revoked versions cannot be re-cleared.
- This resolves the rights-decision workflow in code, but not the actual stadium-model rights evidence, real editor-session acceptance, renderer integration, final video QC, OAuth or human-reviewed social delivery. The 32 MiB upload limit remains.
- Exact head `f002be521e6013a022adb25a5a090c55678225b6` passed isolated verification [45356633949](https://github.com/MketyDigital/Factsport/actions/runs/45356633949), native Cloudflare build [45356633844](https://github.com/MketyDigital/Factsport/actions/runs/45356633844), and protected staging [45356633825](https://github.com/MketyDigital/Factsport/actions/runs/45356633825). Staging verifies the protected deploy/preflight, not the authenticated media-admin review journey. No production route, database, credential or social account changed.


## M105 — original procedural 3D look-dev proof (2026-11-24)

- Added an offline Blender look-dev scene built from original procedural geometry: stadium bowl, pitch markings, goal frames, animated camera path and rolling football. It uses no external models, real teams, player likenesses, logos, provider data or footage.
- Generated and visually inspected a 3-second 960×540 H.264 proof at 24 fps. The clip carries visible “fictional / illustrative / not match footage” disclosure and has no audio or social delivery.
- This demonstrates a true 3D visual direction alongside the private 2D/2.5D storyboard. It is not the required 3–5 minute episode renderer, does not load the owner’s stadium model, and does not satisfy audio, captions, QC, durable render-job or publishing acceptance.
- The owner's `.glb` and source/license evidence are still needed before model-based rendering. No production route, R2 public access, social OAuth or post changed.
- Exact head `2639d84a83d817f6ae7968afce8f2377a5df1357` passed isolated verification [45358005169](https://github.com/MketyDigital/Factsport/actions/runs/45358005169), native build [45358005177](https://github.com/MketyDigital/Factsport/actions/runs/45358005177), and protected staging [45358005256](https://github.com/MketyDigital/Factsport/actions/runs/45358005256). The staging run proves deploy and deny-by-default preflight, not authenticated TV editor acceptance.


## M106 — TV three-mode production architecture (2026-11-24)

- Owner requirement: Factsport TV must support three production modes through one versioned episode/storyboard/render/QC/approval/publishing architecture: **A data-only**, **B licensed highlight-assisted (primary requirement)**, and **C tracking-based independent match reconstruction (advanced, separately quality-gated)**. These are production modes; automatic/assisted/manual describe editing level and remain separate controls.
- Mode B requires resumable private video ingest, a documented commercial/derivative/platform rights grant, event-to-video time alignment, editor-confirmed clip ranges, optional AI segmentation/tracking suggestions, and preserved source originals. AI suggestions cannot establish match events, identities or rights. First Mode B pilot is manual-first with optional assisted analysis.
- Mode A must remain a complete no-highlight fallback using verified facts, original narration, clear 2D data graphics and labeled illustrative 3D scenes. Mode C should prefer an authorized tracking feed; video-derived reconstruction must expose camera calibration/tracking confidence and block low-quality scenes rather than fabricate trajectories.
- Manual path: editor trims highlights, confirms alignment, annotates/corrects tracks and prepares approved media in Studio plus CVAT/Blender or an approved desktop editor; finished render re-enters the same episode for QC and review. Programmatic path: isolated container/GPU render worker for media probing, optional vision inference, Blender rendering and FFmpeg compositing; Workers orchestrate, PostgreSQL records revisions/gates, R2 holds private inputs/outputs.
- Acceptance: golden Mode A and B episodes use the same match snapshot and common scene contract; Mode A succeeds without a video upload; Mode B preserves source lineage and rights grants, supports manual correction and creates a separate derivative; Mode C stays feature-flagged until calibrated tracking, identity/event alignment, rights, human correction and benchmark thresholds are signed off. All modes retain human-reviewed first publication and current cutover gates.
- Detailed contract, candidate tool boundaries and caveats: [TV Media Engine Specification](../product/FACTSPORT-TV-MEDIA-ENGINE-SPEC.md) §2.1 and [TV-001 implementation sequence](../implementation/TV-001-factsport-tv-engine.md) TV2–TV5. No Mode B/C renderer or tracking pipeline is claimed implemented by this planning change.


## M107 — Media-first AdSense boundary and delivery order (2026-11-30)

- Owner clarified the immediate sequence: complete and cut over Media first; then finish and deploy TV; then continue the broader Prediction work. This supersedes the prior parallel-workstream sequencing. Keep the existing free Prediction service and `predict.factsport.com` behavior unchanged during the Media release.
- Route review found `app/matches/page.tsx` passed `showAds={!isPredictionHost}` to `MatchesClientView`, causing the legacy 1xBet welcome-bonus affiliate banner to appear on the public Media fixtures/results inventory. Removed that banner import/placement from the Media match browser.
- Continued the same public-surface scan: changed the article sidebar fixture link label from “Predict” to “Match Centre” (it already linked to `/match/{id}`), and removed “Predict & Win big” from the shared PWA manifest description. Prediction APIs, free-play routes and their dedicated host remain untouched.
- Legacy private Prediction promotions remain isolated in routes/components already restricted to the private product, including the leaderboard and member dashboard. Their host boundary still needs runtime acceptance; this change does not claim Google approval or alter the private product.
- This is one AdSense-separation correction, not Media completion. Full route/content parity, editorial and rights review, current account/site approval, robots/sitemap/ads.txt, responsive/accessibility/performance checks, data/provider/runtime acceptance, backup/restore and rollback remain release gates. No Ads code was enabled.
- Source-only change; no tests, build, staging, or production operation has been run for this checkpoint. Production cutover remains blocked until Media acceptance and rollback evidence pass.


## M108 — Media match structured-data status and serialization (2026-11-30)

- The public match page emitted `https://schema.org/EventLive` for live matches, but Schema.org's `EventStatusType` currently defines EventCancelled, EventMovedOnline, EventPostponed, EventRescheduled, and EventScheduled; `EventLive` is not a supported member.
- Match JSON-LD now adds only recognized cancellation/postponement/reschedule statuses, omits the status field for ordinary/live/completed matches, and uses the shared script-safe JSON-LD serializer to prevent match names or venue strings from ending the script element.
- This is a source-level SEO/security correction. Exact-head type/build, structured-data validator, crawler and staging acceptance remain open; no production change occurred.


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
- This is M74-A/B/E source progress. It does not close manual screen-reader review, route-wide visual/CWV/crawler acceptance, provider freshness/coverage, rights, owner AdSense/legal/consent review, database recovery or route rollback. No production change. Vercel remains outside Factsport. Handoff: `docs/audit/handoffs/M128-MATCH-BROWSING-KEYBOARD.md`.
