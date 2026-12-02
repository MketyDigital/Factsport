Warning: truncated output (original token count: 11153)
Total output lines: 323

Warning: truncated output (original token count: 19495)
Total output lines: 555

# Factsport v2 — production execution plan and cutover gates

**Branch:** `refactor/factsport-v2`  
**Plan owner:** Factsport maintainer  
**Updated:** 2026-12-02
**Status:** Staging foundation exists; product migration is in progress. **Not production-ready.**

This plan operationalizes `docs/audit/ROADMAP.md`, the handoffs under `docs/audit/handoffs/`, the clean-reset policy, provider decisions, and the implementation notes. The master roadmap remains authoritative for product scope. This document is the ordered engineering execution and release checklist. It is intentionally not a list of smoke tests: each phase must deliver working product capability, durable data semantics, operational ownership, and rollback.

**Current release sequence (owner direction, 2026-12-02):** finish and cut over Media first; finish and cut over Factsport TV second; then finish and cut over Prediction. Preserve the existing free-play service and `predict.factsport.com` behavior during Media and TV releases. This supersedes the concurrent release sequencing recorded in the older M93 addendum below. Historical dated checklist states are evidence snapshots; use the latest roadmap/handoff and exact-head workflow evidence for current status.

## 1. Architecture decisions to preserve

| Concern | Production target |
|---|---|
| Web application, APIs and frontend live proxy | Cloudflare Workers using vinext; one centrally managed Factsport deployment with modular routes |
| Primary database | Azure Database for PostgreSQL Flexible Server, database `factsport_v2`, reached only server-side through Cloudflare Hyperdrive |
| Database ingress | Public endpoint restricted to the owner's 15 available Cloudflare IP ranges; owner confirms this is the intended/only available allowlist and accepts the shared Cloudflare egress boundary; TLS required; do not widen ingress |
| Runtime database identity | Dedicated read-only `factsport_v2_reader`; never use bootstrap/admin credentials for app requests |
| Background writers | Separate narrowly scoped PostgreSQL roles/Hyperdrive per job class; no shared omnipotent worker identity |
| Object/media storage | Private Cloudflare R2 behind a MediaStore adapter; public delivery only through reviewed object policies/custom routes |
| Fast live match UX | Preserve ESPN-first matched live data and 3-second frontend refresh/cache; don't route every viewer poll through PostgreSQL or Logic Apps |
| Fixture coverage | football-data.org is primary for its accessible free-tier fixtures; ESPN fills coverage gaps |
| Live/final precedence | ESPN is preferred fast LIVE source for linked fixtures; football-data.org serves unmatched fixtures and FT verification; approved conditional fallback only on independently verified ESPN upstream degradation |
| Automation | Application-owned JobRunner + durable run keys/idempotency; Azure Logic Apps Consumption is the selected third-party automation orchestrator; Cloudflare scheduler alternative remains disabled unless deliberately selected for a job |
| Social | Facebook Graph API and Telegram Bot API remain direct first-party integrations; Buffer/Make-type third-party distribution may use Logic Apps |
| AI and transactional email | Mkety AI and Mkety Mail behind server-only replaceable adapters; every AI article remains review-gated |
| Identity | Factsport-owned immutable user IDs, roles and entitlements; Microsoft Entra External ID in a dedicated customer external tenant for customer sign-in, with OIDC behind an adapter. Media editor identity remains isolated. Customer external tenant `factsports.onmicrosoft.com` is now confirmed in subscription inventory; app registrations, secrets and runtime acceptance remain unverified. Do not use workforce Entra for customers or assume sign-in is live |
| Legacy operational data | Clean start for matches, scores, events, predictions, points, rankings and transient logs; preserve accounts/paid obligations and authored editorial assets only after explicit review |

Do not silently replace PostgreSQL with D1. Do not make a provider change that breaks stable internal match IDs, prediction references, authored article slugs, or paid entitlement obligations.

## 2. Existing infrastructure: verified evidence

### Cloudflare and database resources

| Resource | Verified identity | Intended use |
|---|---|---|
| Original admin Hyperdrive | `factsport-v2-postgres`, `08cee41a81be4c3980450be9563af5e2` | Controlled migrations/bootstrap only |
| Runtime Hyperdrive | `factsport-v2-runtime-postgres`, `895cca4c06104b8ab9f7c1b72a8ba18f` | App reader; TLS, cache disabled, origin pool 5 |
| Schedule Hyperdrive | `factsport-v2-schedule-postgres`, `eb634fef8bb443839fd0847c6c370f85` | Schedule-only fixture writer |
| ESPN Hyperdrive | `factsport-v2-espn-postgres`, `c5166b8496624a80a0a77c750585c271` | ESPN live-field writer; never settlement |
| App staging Worker | `factsport-v2-staging` | Protected vinext staging app |
| DB/R2 smoke Worker | `factsport-v2-db-smoke` | Protected, read-only dependency probe |
| Schedule Worker | `factsport-v2-schedule-sync` | Staging fixture import, twice-daily UTC Cron |
| Media bucket | `factsport-v2-media-staging` | Private R2 staging bucket |

The original admin Hyperdrive is intentionally different from the runtime Hyperdrive. The one-time setup workflow read the existing `DATABASE_URL` GitHub secret only inside Actions, verified its target identity without printing it, used a temporary Cloudflare Worker to create a random-password `factsport_v2_reader`, created runtime Hyperdrive `895cca...`, verified a connection using that identity, and removed temporary bootstrap/check Workers. It did **not** place the database URL into the application Worker. The app binds the resulting restricted Hyperdrive ID directly.

Evidence:
- Runtime reader provisioning: [41675097638](https://github.com/MketyDigital/Factsport/actions/runs/41675097638)
- Schedule writer + initial PL import: [41695514082](https://github.com/MketyDigital/Factsport/actions/runs/41695514082)
- Schedule Cron registration and protected health: [41696849300](https://github.com/MketyDigital/Factsport/actions/runs/41696849300)
- ESPN writer provisioning: [42046871411](https://github.com/MketyDigital/Factsport/actions/runs/42046871411)
- ESPN writer positive/negative privilege verification: [42047371419](https://github.com/MketyDigital/Factsport/actions/runs/42047371419)
- ESPN dry-run reconciliation preview: [42050234345](https://github.com/MketyDigital/Factsport/actions/runs/42050234345)
- Latest recorded app staging: [42172478876](https://github.com/MketyDigital/Factsport/actions/runs/42172478876)
- Latest recorded Hyperdrive/R2 smoke: [42175276021](https://github.com/MketyDigital/Factsport/actions/runs/42175276021)

These are staging results, not production cutover approval. The schedule Cron is registered, but actual automatic scheduled invocation and refresh have not yet been observed in the recorded evidence. The ESPN preview is read-only and no match links or scores were written.

### Immediate code correction in progress

The staging app's `/api/matches` response previously used `Cache-Control: public, s-maxage=60` despite requiring a staging access-token header. That could allow an intermediary configured to cache the route to reuse a protected response. The v2 branch now emits `private, no-store, max-age=0` in staging while retaining the production public cache policy. The app-staging workflow is being extended to assert the header, test an unauthenticated request after an authorized one, and then re-test authorized access.

## 3. Ordered delivery workstreams

### P0 — Foundation and release controls

- [ ] Pin an immutable legacy baseline and record exact branch/commit ancestry.
- [ ] Maintain a file-by-file route, page, component, database-call, provider, cron and integration inventory.
- [ ] Keep all modernization work on `refactor/factsport-v2`; no production DNS/routes/jobs/data changes during implementation.
- [ ] Establish deterministic installs (`npm ci`), lint, typecheck, unit, integration, Worker build and browser test gates.
- [ ] Add staging smoke coverage for cache isolation, auth boundaries, error paths, R2 access policies, Hyperdrive role identity and Cron execution.
- [ ] Preserve backups/restore paths for legacy Supabase, media and identity data; do not delete old data.

**Exit:** reproducible baseline and green CI with staging-only deploy boundaries.

### P1 — PostgreSQL schema, roles and durable job foundation

- [x] First clean-start migration created four base tables: `matches`, `app_users`, `external_identities`, `job_runs`.
- [x] Dedicated app reader Hyperdrive created and used by staging app.
- [x] Separate schedule writer and ESPN live-field writer provisioned.
- [ ] Review effective grants for every role, including PUBLIC privileges, role memberships/attributes, schema/database rights, function EXECUTE, sequence rights and column-level permissions. The current reader bootstrap verifies only selected negative privileges; strengthen this before treating it as production least privilege.
- [ ] Add migration ledger/checksum/ordering and forward-only versioned migrations; no ad-hoc schema mutation from app startup.
- [ ] Build remaining schema domains: teams, competitions/seasons, provider identity mappings, standings, match events/lineups/stats, predictions, eligibility, campaigns, VIP/entitlements, settlement ledger, editorial/CMS, media metadata, chat, MOTM votes, admin roles, audit events, notification/social outbox and session storage as required by selected auth provider.
- [ ] Add explicit FK/delete policies, check constraints, indexes, optimistic versioning, transaction boundaries and retention rules.
- [ ] Add transactional outbox and durable idempotency for scheduled jobs and external side effects.
- [ ] Create dedicated identities for app read,…6153 tokens truncated… successful round trip through Factsport's callback/session, exact issuer+subject mapping, active publisher role, and real CMS draft/review/publish/unpublish/logout. M82 recorded a callback blocked by middleware; later synthetic staging coverage is not a substitute for that real account test. Do not request another registration.

This does not close P9A. Complete public Media parity and visual/accessibility/rights/SEO/CWV review, provider-fed lifecycle/standings, V2 backup/PITR/restore, route/DNS rollback rehearsal, load/security, and owner legal/AdSense decisions remain open. Keep production cutover blocked until all P9A evidence is complete and the written Media-only go/no-go is recorded. Prediction P9B and TV P10 remain separate.


### 2026-11-23 — M93 owner direction update

Free anonymous Predictions remain a required feature on `predict.factsport.com`; AUTH-005 is active. Public Media (`factsport.com`) remains prediction-free, including its page UI and submission API. At the time of this 2026-11-23 note, TV was treated as a concurrent required workstream and the whole program was gated on combined acceptance. That sequencing has been superseded by the 2026-12-02 owner direction at the top of this plan and in [ROADMAP](./ROADMAP.md). The still-valid safety constraint is that each host/system cutover needs its own accepted evidence and rollback plan; free-play Prediction remains isolated on its dedicated hostname. See [TV-001](../implementation/TV-001-factsport-tv-engine.md).


### 2026-12-02 — M119 current-head audit and release-order reconciliation

The workspace was recreated from upstream branch head `b3dcec23150bd0b552e0e2b91c4704496c676dde`, a documentation-only commit whose code parent is `d7e5faafb993dc75b129553f50f1024c1233b545`. Source commit `1ecf9e6b5401ea731231205e5eefba2bd5d29703` adds a Next core web-vitals ESLint configuration and safely escapes literal JSX quote/apostrophe characters without changing displayed copy. Local verification passed: `npm ci`, 314/314 engine tests, TypeScript, ESLint (warnings only), and `npm run build:vinext`. The native Worker build completes; existing build warnings are recorded in the handoff. Remote exact-head checks for the new source commit have not yet run.

The latest prior exact product-head checks on `d7e5faafb993dc75b129553f50f1024c1233b545` passed isolated verification `46692949570`, native Cloudflare build `46692949518`, and protected staging `46692949945`. The docs-only upstream head passed isolated verification `46694298553`. A Vercel status context remained failing on the docs head and is not evidence of failure in the Cloudflare workflows; its integration ownership/current relevance is unresolved.

M118 protected staging covered 38 route/viewport states and reported zero serious axe findings. The inspected `/matches` captures at 320px and 1440px had no horizontal overflow. Staging exposed only one fixture, so this is route/UI acceptance evidence, not adequate competition or live-data coverage.

**Current release sequence:** Media cutover → TV cutover → Prediction cutover. Keep free-play Prediction and `predict.factsport.com` unchanged during Media and TV releases. This updates the historical M78/M93 sequencing and aligns the execution plan with M107 and the owner's current instruction.

**Media remains no-go** pending representative provider data/freshness and cache/load evidence; a real Entra editor callback with issuer+subject mapping and distinct author/reviewer/publisher controls; rights/public-content review; complete responsive, keyboard/screen-reader, performance and crawler acceptance; owner-confirmed AdSense account/site, policy, legal and consent checks; V2 database PITR restore; route separation and rollback rehearsal; and resolution/ownership of the failing Vercel context. No production route, DNS, data, secret, schedule, or AdSense configuration changed during this audit. Full details: `docs/audit/handoffs/M119-MEDIA-AUDIT-AND-CUTOVER-READINESS.md`.


### M93 implementation update — 2026-11-23

The Predict landing now exposes free fixtures without registration and the match-detail submit UI is guarded by the exact configured subdomain and submission-ready flag; match-list advertisements are suppressed on the Predict host. The submission API uses the same host boundary. TV has an offline planner, reviewable social package, server-only YouTube resumable-upload primitives, and a read-only `/admin/tv` storyboard prototype. Rendering, storage/outbox, OAuth connection, rights and end-to-end acceptance remain open. No production posting has occurred.


### 2026-11-24 — M100 TV editorial planning accepted in staging

Exact source head `aa0a5e9` passed isolated verification [45324494210](https://github.com/MketyDigital/Factsport/actions/runs/45324494210), the native Cloudflare build [45324494239](https://github.com/MketyDigital/Factsport/actions/runs/45324494239), and protected staging preflight [45324494220](https://github.com/MketyDigital/Factsport/actions/runs/45324494220). TV now supports persisted episode drafts, evidence-linked narration, independent script review and a stored text-only storyboard. Staging verification confirms deployment and deny-by-default boundary only; it does not verify the authenticated TV editor journey or real content review. Rights evidence, production-quality render/audio/caption QA, private asset storage, OAuth and human-reviewed social delivery remain required before TV launch. The current free Prediction subdomain and production routing are unchanged.


### 2026-11-24 — M101 private storyboard visual acceptance

Exact source head `454c932` passed isolated verification [45342942972](https://github.com/MketyDigital/Factsport/actions/runs/45342942972), native Cloudflare build [45342942964](https://github.com/MketyDigital/Factsport/actions/runs/45342942964), and protected staging deploy plus deny-by-default check [45342943031](https://github.com/MketyDigital/Factsport/actions/runs/45342943031). The new visual layer is a private concept preview only. It does not satisfy video rendering, asset-rights, audio/captions, output QA, OAuth, social dispatch or authenticated owner-editor acceptance. No production cutover or social post occurred; the existing free Prediction domain remains unchanged.


### 2026-11-24 — M102 TV evidence display

Exact source head `3f0d6c6` passed isolated verification [45343476559](https://github.com/MketyDigital/Factsport/actions/runs/45343476559), native Cloudflare build [45343476547](https://github.com/MketyDigital/Factsport/actions/runs/45343476547), and protected staging [45343476525](https://github.com/MketyDigital/Factsport/actions/runs/45343476525). The Studio preview shows fact sources and observation timestamps alongside narration. This improves human review only; source/asset rights, render/audio/caption QA, OAuth, social publishing acceptance, and real editor browser verification remain open. No production routing or social content changed.


### 2026-11-24 — M103 private TV model intake

Migration 0053 established the TV model library and episode links; guarded staging migration [45353663369](https://github.com/MketyDigital/Factsport/actions/runs/45353663369) verified the isolated `factsport_v2` database and 54 checksummed migrations (0–53). Disposable PostgreSQL migration verification [45353666408](https://github.com/MketyDigital/Factsport/actions/runs/45353666408) passed. Code head `cb2d13a` passed isolated verification [45354250796](https://github.com/MketyDigital/Factsport/actions/runs/45354250796), native Cloudflare build [45354250921](https://github.com/MketyDigital/Factsport/actions/runs/45354250921), and staging [45354251013](https://github.com/MketyDigital/Factsport/actions/runs/45354251013). The private `.glb` intake stores user-submitted provenance as pending; no model has been rights-approved or used to render. The owner has not attached the stadium file or identified its source page. No production routes, credentials, public uploads or social posts changed.

### 2026-11-24 — M104 TV asset rights-review workflow

Added a media-admin-only rights decision path for private model assets. It records the reviewer, timestamp, evidence links and rationale in provenance and the TV audit log. Clearing is blocked without a license name, HTTPS evidence URL and meaningful note; the uploader cannot clear their own asset, and revoked versions cannot be restored. This code path does not verify the truth of an external license page, render the model, or authorize publication. Exact-head CI/staging evidence remains pending.

Exact head `f002be521e6013a022adb25a5a090c55678225b6` passed isolated verification [45356633949](https://github.com/MketyDigital/Factsport/actions/runs/45356633949), native build [45356633844](https://github.com/MketyDigital/Factsport/actions/runs/45356633844), and protected staging [45356633825](https://github.com/MketyDigital/Factsport/actions/runs/45356633825). The workflow proves the protected deploy/preflight; a real media-admin session reviewing a real asset is still pending.


### 2026-11-24 — M105 original 3D look-dev proof

Rendered and visually inspected an original 3-second, 960×540, 24-fps Blender stadium/football animation with visible fictional-scene disclosure. The isolated preview uses procedural geometry only. It is not a match episode, is not connected to production data, has no audio/captions or publishing flow, and does not clear or consume the owner's stadium model.

Exact head `2639d84a83d817f6ae7968afce8f2377a5df1357` passed isolated verification [45358005169](https://github.com/MketyDigital/Factsport/actions/runs/45358005169), native build [45358005177](https://github.com/MketyDigital/Factsport/actions/runs/45358005177), and protected staging deploy/preflight [45358005256](https://github.com/MketyDigital/Factsport/actions/runs/45358005256). Authenticated TV Studio and real asset-rights acceptance remain pending.
