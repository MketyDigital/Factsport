# Factsport modernization — master roadmap
Status: V2 refactor active; full clean-start database migration chain applied to factsport_v2 on 2026-11-18; broader Media/Prediction acceptance and production remain open | Repository: MketyDigital/Factsport | Branch: refactor/factsport-v2
Updated: 2026-12-08

## Current release order and status — 2026-12-04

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
- See `docs/audit/DB-002-clean-reset-policy.md` for class-by-class rules, risks and acceptance gate.## Evidence labels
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
### M5 — framework/toolchain modernization- [ ] Upgrade Next.js/React/TS/Tailwind/lint/test dependencies in small groups; remove deprecated scripts.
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
- [x] Add a `media_admin`-only AI provider settings page with encrypted admin-entered Enterprise/Assist credentials; provider API keys are not Worker bindings. The separate `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` is required to encrypt/decrypt stored credentials and must remain stable across deployments.
- [ ] Provision and retain the staging encryption master secret, apply migration 0057, and verify one scoped Enterprise or Assist key/model in the intended account. Provider access is not verified by the code existing.
- [x] **SOURCE IMPLEMENTED, STAGING NOT VERIFIED:** Add a protected Logic Apps-triggered AI draft path for fixture previews, verified final-match analysis and results roundups. It reads canonical match snapshots, checks freshness and final-result verification where required, rechecks fingerprints, uses an idempotency/reconciliation ledger and saves only unpublished, review-required drafts. Migration 0058 and the disabled-by-default Logic App template still need current-head staging apply/deploy and a protected run.
- [x] **SOURCE IMPLEMENTED, STAGING NOT VERIFIED:** Fold the legacy five-minute Football-data result verification into the single sports Logic App, following successful ESPN sync, with a dedicated bearer token and secure action inputs/outputs. The previously separate result Logic App staging helper is retired; deploy and verify the consolidated definition only during the one owner-directed final Media staging window.
- [ ] Verify provider/model access and cost controls with an admin-configured key; implement any required cost receipt integration. Provider credentials are not deployment bindings.
- [x] **SOURCE IMPLEMENTED, NOT RUNTIME VERIFIED:** Validate every AI draft paragraph against exact canonical match field paths and scalar values, reject unknown/mismatched evidence and recheck the source fingerprint after generation. This establishes cited-value provenance, not natural-language entailment; human verification and approval remain required, and drafts are never auto-published.
- [ ] Generate and review original rights-cleared editorial 2D/3D match artwork for news; keep team marks as supporting details, not the whole composition.
- [x] **M74 visual foundation — SOURCE COMMITTED, NOT RELEASE VERIFIED:** reuse existing match/pitch/timeline/OG UI; add lightweight shared CSS 2.5D elevation, accessible statistics cards that preserve missing data, higher-quality homepage hero/fixture cards, visual standings rank/points/form, and branded standings Open Graph preview using the existing generator. See `docs/audit/handoffs/M74-MEDIA-VISUAL-SYSTEM-MATCH-CENTER-AND-SHARE.md`.
- [x] **M74-A source implemented; browser acceptance pending:** responsive scoreboard and status, evidence-backed 2D pitch/XI, match timeline and available stat comparisons, with the existing fast ESPN path and canonical slow snapshot. No momentum or lineup is invented when source data is missing. Recent work aligns status, focus/keyboard behavior and reduced-motion effects across match surfaces.
- [x] **M74-B source implemented; real-data/browser acceptance pending:** editorial homepage, featured/live fixture surfaces, responsive match cards, scores/form where verified, highlights, mini standings, and loading/empty/error states are wired through the public Media read models. Prediction surfaces remain host-separated.
- [x] **M74-C source implemented within supported provider coverage; freshness and browser acceptance pending:** standings use current provider rows and form, unknown values stay explicit, unsupported query values 404, and table links are limited to the five supported league tables. Competition routes cover the 26-name ESPN catalog and use stage/group presentation only where source records provide it; no cup standings are fabricated.
- [x] **M74-D source implemented; public crawler, rights and route acceptance pending:** `/api/og` includes article, versus/preview, live, FT result, lineup, standings, MOTM and pitch cards. Match/article metadata selects cards only when required facts are present; the implementation does not authorize unreviewed external imagery.
- [x] **M74-E source implementation present; measured acceptance pending:** responsive layouts, keyboard labels/focus, reduced-motion behavior, image loading priorities and cache/version paths are implemented and covered by source checks. Core Web Vitals, contrast/screenshots, public crawler delivery, rights revocation and every viewport/assistive journey still require real staging review.
Gate: full route-to-component acceptance on homepage, matches, standings, match-details (every tab), news, previews/social and mobile, with screenshot review and controlled staging, alongside editorial/AdSense compliance.
### M9 — games, community, VIP enhancement
- [ ] Preserve existing prediction engines and documented How-to-Play requirements.- [ ] Expose transparent rule progress; qualify rewards correctly; protect admin operations.
Gate: score reconciliation and eligibility tests passing.

### M75 — guest fan-rating completion and CI source-repair milestone
- [x] Recover successful GitHub isolated verification and Vinext build on `eb228e89` after identifying actual failures in prior M74 source/test contracts, restoring TypeScript-safe editorial rights and visitor-cookie logic. See `docs/audit/handoffs/M75-V2-ROUNDUP-CI-AND-ANONYMOUS-RATINGS.md`.
- [x] Replace active match-detail Player Ratings external Worker URL with a **disabled-by-default, PostgreSQL-only and account-free** Media feature (migration 0048, visitor cookie, Turnstile, reader totals, duplicate-per-player vote constraint, private vote-state reader).
- [x] Current-head source verification: engine suite, TypeScript, Vinext build and exact-head Cloudflare source workflows are current through M169. Protected staging SQL acceptance and role-denial checks remain for the one consolidated Media staging window after source completion.
- [x] Audit active V2 source/config for legacy external Worker calls and D1 bindings: M170 found no direct legacy live/chat/ratings Worker calls or D1 usage under `app/`, `lib/`, `workers/` or root Wrangler configs. The audit does not inspect historical Git objects or deployed Cloudflare account scripts. Keep archived source for reference and preserve legitimate Media rewriting.
- [ ] Complete full M74 visual all-tabs/Media pages and branded social templates before release.
Gate: veri…21838 tokens truncated… (
                NULL, ${fixture.espn_id}, ${fixture.league}, ${fixture.home_team},
                ${fixture.away_team}, ${fixture.match_date}, ${fixture.status},
                ${fixture.home_logo}, ${fixture.away_logo}, 'espn', now()
              ) ON CONFLICT (espn_id) DO NOTHING
              RETURNING id::text
            `;
            count += inserted.length;
          }
          return count;
        });
      }
    }
    return Response.json({
      ok: providerErrors.length === 0, dryRun, writesPerformed: dryRun ? 0 : insertsApplied,
      database: 'factsport_v2', role: 'factsport_v2_schedule_writer',
      dateFrom: from.toISOString(), dateTo: to.toISOString(), competitionsChecked: competitionEntries.length,
      fixturesScanned, plannedInserts, insertsApplied, matchedExisting, alreadyLinked, ambiguous,
      ignoredStatus, ignoredFake, ignoredOutsideWindow, providerErrors,
    }, { status: providerErrors.length ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    return Response.json({ ok: false, error: 'espn_cup_fixture_sync_failed',
      sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    if (sql) { try { await sql.end(); } catch { /* preserve the sanitized response */ } }
  }
}
export default {
  async fetch(request, env) {
    try { return await handle(request, env); }    catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : 'UnknownError';
      console.error('Factsport ESPN cup fixture handler escaped guarded path', name);
      return Response.json({ ok: false, error: 'espn_cup_fixture_sync_unhandled' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};\n\n- **M172 result-review hardening (2026-12-08):** the `media_admin` review route uses no row lock on the read-only Football-data candidate ledger, keeps its least-privilege grants intact, and pages the full open queue in 100-row keyset pages with visible keyboard focus. Local engine suite (433/433), typecheck and native Vinext build passed; exact-head isolated verification `48046037845` and native build `48046037806` passed on `740d6a3162dafd123e313085cc809ba7b5ee4db6`. Migration 0060 is still unapplied; staging run `48042250027` was on prior head `f5d5ee7` and its migration job was skipped. The latest staging probe showed 354 matches in six competitions, 21 FT, and 217 overdue scheduled rows, all Football-data sourced and unlinked to ESPN (8 aged 6–48h, 31 aged 48h–7d, 178 older than 7d). Source timestamp reports row-content writes, not provider poll receipts. See M139 for the workflow-dispatch and AI-secret gates.\n