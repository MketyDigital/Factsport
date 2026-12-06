# M119 — Media audit, release-order reconciliation, and cutover readiness

**Date:** 2026-12-02  
**Branch:** `refactor/factsport-v2`  
**Current branch head:** `180949606a2836d9b05b4f059eedb6bb85fc3768`
**Verified product tree:** `1d1d5a4906a19e2ac7a2d41e55e3349fa16cc5c8`
**Status:** Local checks and exact-head Cloudflare verification/build/staging pass; production Media cutover is not ready.

## Owner-directed release order

1. Complete Media acceptance and cut over Media.
2. Complete Factsport TV acceptance and cut over TV.
3. Resume Prediction completion and cut over Prediction.

Preserve the current free-play Prediction service and `predict.factsport.com` behavior during Media and TV releases. Keep Prediction routes and APIs off the public AdSense Media surface. This order supersedes the concurrent-workstream wording in M93 and the older M78 sequence; those entries remain as historical decision records. ROADMAP M107 already recorded this sequence; this checkpoint aligns the current roadmap and production execution plan with the owner's latest instruction.

## Audit scope and record hierarchy

Reviewed the current V2 branch history and the governing release records: `docs/audit/ROADMAP.md`, `docs/audit/PRODUCTION-EXECUTION-PLAN.md`, `docs/audit/V2-PARITY-REBRAND-ADSENSE-ACCEPTANCE.md`, route/page/component/data-migration/role-privilege matrices, Media news provenance and sports/provider audits, Media/Auth/DB/cloud/security/worker audit notes, implementation readiness notes, TV product and implementation specs, and the Media/TV/Predict handoffs through M118. Older dated notes are evidence snapshots and may describe completed, failed, or superseded states. For current decisions, use this handoff, the latest roadmap entry, and exact-head CI/staging evidence together.

The audit found the most important stale conflict: M78/M93 describe previous release sequences. They are explicitly superseded by the current owner order above. The existing free-play Prediction feature remains required and isolated on its own hostname; it is not being removed or changed by the Media release.

## Branch and local verification

- Upstream branch was at `b3dcec23150bd0b552e0e2b91c4704496c676dde`, a documentation-only head whose code parent is `d7e5faafb993dc75b129553f50f1024c1233b545`.
- The source change adds `.eslintrc.json` extending `next/core-web-vitals` and escapes JSX apostrophe/quote literals in existing copy without changing rendered wording. The local source patch was `1ecf9e6b5401ea731231205e5eefba2bd5d29703`; its published GitHub commit is `364b7a464e5150398cf9a8d35dfdb17ec4eec663`.
- Fresh local verification passed: `npm ci`; `npm run test:engine` (314/314); `npm run typecheck`; `npm run lint` (exit 0, warnings only for existing React Hook dependency and raw `<img>` findings); `npm run build:vinext` (exit 0); and `git diff --check`.
- The native build reports existing ecosystem/build warnings (middleware convention, import optimization, sourcemap/chunk warnings and route classification); no build error remains.
- Exact product-tree checks on `5a351408b29447dea25b95deb1b02bb9ca0ed43d`: isolated verification [46851977942](https://github.com/MketyDigital/Factsport/actions/runs/46851977942), native Cloudflare build [46851977729](https://github.com/MketyDigital/Factsport/actions/runs/46851977729), and protected staging/read-only DB preflight [46851977702](https://github.com/MketyDigital/Factsport/actions/runs/46851977702) all passed. The current docs-only branch head `84e804b4ae8d4481b883a0291aa29f2cf0d787da` passed isolated verification [46852767598](https://github.com/MketyDigital/Factsport/actions/runs/46852767598).
- **Vercel is outside the Factsport deployment system and is not a release signal or gate.** Factsport builds and deploys through Cloudflare Workers; successful Cloudflare exact-head workflows are the relevant CI/deployment evidence.

## Latest Media acceptance evidence

M118 captured 38 route/viewport states in protected staging. Axe reported zero serious findings. The `/matches` screenshots at 320px and 1440px were inspected and showed readable content without horizontal overflow. Staging had only one visible fixture, so provider breadth, competition completeness, freshness, live/final correctness and cache/load behavior remain unproven. This is route/UI evidence, not full Media launch approval.

Source coverage already present in the branch includes the Media homepage, matches/match detail, standings/tournaments/news/search/highlights and live routes; match-center timeline/pitch/data surfaces; live polling through the canonical V2 read path; newsroom/editorial APIs and PostgreSQL-backed public reads; share controls and generated OG cards; audio/video/player/studio route families; ratings/MOTM/community features behind flags and access boundaries; AdSense/Prediction host separation; and the relevant migration, role, rights, and staging scaffolding. Presence in source or a passing route smoke does not prove that live provider data, actual identity, assets/rights, production settings, or external services are ready.

## Remaining Media go/no-go gates

- **Sports data and speed:** stage multiple representative competitions and live/finished fixtures; reconcile provider identity, kickoff/status/score/event data; measure source freshness, error/stale fallback, CDN cache and viewer load. Preserve the approved ESPN-first and football-data.org coverage/fallback semantics.
- **Editorial identity and controls:** complete the real Entra callback with the owner's already-registered account; verify exact issuer + subject against the linked identity and active role; pass distinct author, reviewer and publisher checks, draft/review/publish/unpublish/logout, and negative authorization paths.
- **Content, assets, and rights:** review the public route/feed/metadata/share inventory; attest source and license for every shipped crest, image, audio/video, stream and social derivative; demonstrate takedown/cache invalidation and no fabricated match facts.
- **Browser and crawl acceptance:** page-level desktop/mobile review, keyboard and screen-reader journeys, reduced-motion behavior, measured performance/Core Web Vitals, canonical/JSON-LD/OG behavior for real routes, robots/sitemap and live `ads.txt` delivery.
- **AdSense and legal:** owner confirms the actual publisher account/site Ready state, seller line, policy/content eligibility, disclosures, consent setup and current legal/privacy details. No approval is inferred and no AdSense code is enabled by this handoff.
- **Recovery and route safety:** perform V2 `factsport_v2` PITR/restore into an isolated target; inventory every production route, worker, DB, identity, payment/VIP, scheduler and side effect; rehearse Media-only routing and rollback while proving the existing Prediction host and behavior remain intact.
- **Cloudflare release evidence:** require exact-head isolated verification, native Cloudflare build, protected staging/runtime preflight and the route-specific acceptance evidence below. Vercel is not part of this system and is excluded from the go/no-go.
- **Final release:** capture exact-head verification/build/staging, browser and operational evidence, then review a written Media-only go/no-go and rollback package before production cutover.

## Follow-on phases

After Media is accepted and cut over, finish TV's independent renderer/media modes, data/rights lineage, assets, render queue, audio/captions/QC, human approval, OAuth and social publication acceptance, then perform its own cutover and rollback. Only after TV cutover, resume Prediction gameplay, identity, submission, settlement, VIP/payment/prize and recovery acceptance on its dedicated host. The current free-play production service is preserved until that phase is ready.

## Change boundary

This checkpoint changes V2 source and documentation only. It does not alter production Workers, routes, DNS, databases, credentials, schedules, identity tenants, legacy services, AdSense settings, or external publications. No production cutover is authorized by passing local checks or staging smoke alone.


## Staging verification update — 2026-12-06

- Sports sync now has one staging scheduler owner: the enabled Azure Logic App. Cloudflare schedule arrays for the football-data schedule and competition snapshot Workers were API-verified empty. The owner's first Logic App run succeeded; ongoing freshness across several cycles is still to be observed.
- The staging database contains all 55 checked-in migrations (0–54). The social dispatcher uses its own least-privilege login and TLS-required Hyperdrive; privilege checks confirm no access to matches, Prediction data or editorial articles. The staging app binds this config only after verifying its exact identity.
- Exact-head staging deployment [47639968200](https://github.com/MketyDigital/Factsport/actions/runs/47639968200) passed regression/type checks, native Cloudflare build, protected database preflight, deny-by-default checks, Media route smoke and 40-page/viewport visual captures with zero serious Axe findings.
- These results close staging scheduler ownership and add staging app evidence. They do not prove changing LIVE/HT/FT data transitions, external social provider delivery, complete rights/AdSense/legal approval, isolated restore/rollback, owner-account Entra access, or production readiness. Provider secrets/readiness remain off and no social posts were sent.
- Production routes, DNS and the current free-play Prediction service remain unchanged. Media production cutover is still gated by the remaining go/no-go items above.
