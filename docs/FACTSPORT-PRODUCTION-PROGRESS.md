# Factsport production progress and resume checkpoint

Last checkpoint: M493 — 2026-12-30 00:35 UTC, successful production activation; M494 source verified, release pending.
This is the central continuation record. Keep exact source, deployment and verification receipts; distinguish source, deployment and live business outcomes. Never record secrets or provider credentials.

## Current verified production baseline

- Worker: `factsport-v2-staging` (historical name; serving production).
- Active version: `ec7eb27d-c7c1-4e24-8d4c-4f19d229496b` (M493).
- Source: `d6306bcf84dd731581e132c965b3ba32b9ce274b`, branch `codex/media-m493-editorial-freshness-contract`, PR #473.
- Release control PR #474, commit `cdebf674d7f932bec9bd10034c1558b59272a104`, [run 52646387639](https://github.com/MketyDigital/Factsport/actions/runs/52646387639) passed Dec 30 00:35 UTC; activation artifact 18198645427. Source CI 741/741 tests passed. Essential and browser acceptance and read-only receipt queries passed. Canonical login initiation remains unverified from CI.
- Rollback version: `fe31c21d-b4c1-4b4f-bbe6-572548e9bd7d` (M492, source 3d2da49; release run 52625047645).
- Migration 0080 applied once in run 52292009170, ledger 81 entries, temporary migrator deleted. No new migrations in M492/M493.
- No changes to routes, Version URLs, bindings, scheduler or channel settings. Main remains operational workflow/documentation history, not active app source. Natural scheduled generation and Facebook delivery still require evidence.

## Historical M491 preflight and failed attempts (superseded)

The following is retained as history, not current execution instructions. The M491 release used the established migration and version activation method instead; the preview URL gate no longer blocks release.

Candidate `75d67a31e1495d2b8ecb803bdba11f4f58e847dd` passed [source CI](https://github.com/MketyDigital/Factsport/actions/runs/52105333092) and [disposable PostgreSQL CI](https://github.com/MketyDigital/Factsport/actions/runs/52105333195). M433’s successful migration job already recorded 0079 (`0079_factsport_preserve_standings_crest.sql`); M491 restores that exact Git blob and uses 0080. No staging environment or live mutation is needed for preflight.

After review, run **Factsport Media - M491 production preflight (read only)** from `main` with `VERIFY-M491-PRODUCTION`. It verifies the recorded active Worker and rollback version, reader and editorial database origins, and the full live ledger through 0079. If anything differs or cannot be read, stop and reconcile; do not substitute a different database or reuse an old receipt. A passing preflight does not prepare or activate a version or apply a migration. Publish the run receipt here before proposing rollout and recheck live identity and checksums immediately before any write.

M491 direct preflight [52107363600](https://github.com/MketyDigital/Factsport/actions/runs/52107363600) confirmed the active Worker, rollback artifact, and reader/editorial Hyperdrive origin checks. The GitHub-hosted runner could not complete the direct PostgreSQL query; this is not evidence of ledger drift. The fallback **M491 live ledger audit via Hyperdrive** is manual-only (`VERIFY-M491-VIA-HYPERDRIVE`), uses the existing admin Hyperdrive, and requires a fresh read-only ledger fingerprint and verified deletion of its run-scoped Worker before accepting the receipt. It does not apply 0080, change database access, or create staging. If cancellation or an API failure prevents cleanup verification, reconcile the exact run-scoped Worker named in the job log before retrying; the request token expires after five minutes and does not delete the Worker.

The first Hyperdrive audit ([52111432973](https://github.com/MketyDigital/Factsport/actions/runs/52111432973)) matched the live 80-entry ledger, verified deletion of the temporary Worker, and passed the final metadata checks. It failed while formatting the summary, so it is not an accepted rollout receipt. The workflow now tests the same receipt formatter before loading production credentials. Require a green rerun before proceeding; neither 0080 nor application traffic changed in the first run.

The corrected audit ([52112215345](https://github.com/MketyDigital/Factsport/actions/runs/52112215345)) passed, including the ledger receipt and verified cleanup. Next, dispatch **M491 prepare version (no traffic change)** from `main` with `PREPARE-M491-NO-TRAFFIC`. It pins that audit and the candidate checks, requires the recorded M489 version to be active and latest with version previews disabled, rehearses the exact build package without Cloudflare writes, then uploads a version without deploying it. The receipt records the inactive version and unchanged baseline. If the upload was attempted but no verified receipt is available, reconcile Cloudflare versions before retrying. An inactive-version receipt does not authorize activation: recheck the live ledger immediately before applying 0080 and verify the migration receipt before any traffic change.

The first prepare-only run ([52113839035](https://github.com/MketyDigital/Factsport/actions/runs/52113839035)) stopped before uploading because Cloudflare did not confirm that version URLs were disabled. Dispatch the same workflow from `main` with `INSPECT-M491-VERSION-URLS` to read just the two routing flags. This runs a separate GET-only job, never the prepare job. A missing or ambiguous response does not clear the upload gate; do not change the `workers.dev` route or retry preparation until the version URL setting is reconciled.

## Owner decisions / invariants

- Continue autonomously with bounded implementation, tests and guarded releases; no routine manual confirmation.
- X1 and X2 parent channels are intentionally disabled. Keep their saved distinct templates and artwork-preferred/text-fallback behavior; never enable them as part of testing.
- Social article posts: short summary plus canonical link; channel-specific wording; use only enabled destinations/routes, no blind retry of unknown provider outcomes, no historical replay.
- Automated news/analysis: factual references, original creation date, legitimate publication/review audit; no fake human reviewer, no weakening evidence validation or safety guards.
- Editorial rights/attribution fields optional for owned media, but retain exclusion of expired/rejected assets and signed playback safety.
- Production naming cleanup requested after functional work; retain genuine test resources and editorial preview feature labels. Do not rename physical resources without dependency inventory and verified cutover.

## Milestone history (verified vs pending)

| Milestone | Change | Evidence / state |
|---|---|---|
| M443/M455 | Scheduler subject isolation | Source 581eec0bf45a7cb54df02007dde0f3e7d834b787; release 50996999067 passed |
| M457 | Homepage Match Guide removal, distinct social captions, hashtags, competition/player stats | Source 07d25edbb234e678d24081fe4d3fbafb93c90543; release 51008431428 passed |
| M459/M460/M462 | X lineup/kickoff artwork preferred, text fallback; ambiguous media outcomes not replayed | Source 3da0075c61b4cdc08374c417c516c54f5c9d061b; release 51038991402 passed |
| M466 | Original template rendering preflight, 16 templates / 21 scenarios | Run 51065229021 passed, no provider sends |
| M472/M476 | Restore exact original templates including disabled parents, preserving enable flags | Runs 51145120179, 51154867097 passed; 16 restored |
| M473/M484/M485 | Audit channel wording and historical completion semantics | Run 51531053547 passed; restored X goals/kickoff/fulltime captions distinct; 402 historical paired completed identical X captions pre-restoration; no active X post proof because paused by owner |
| M478/M479 | Read-only newsroom/social audit | Run 51275415571 passed; evening digest Dec 22 published with pending admin review, Telegram completed; Buffer FB unknown result dead-letter, no blind retry |
| M480/M481 | Scheduler and production naming inventory started | No application change |
| M482/M483 | Read-only candidate and fixture coverage diagnostics | Runs 51530165986 and 51530829871 passed; Dec 21=4, Dec 22=2, Dec 23–25=0, Dec 26=19 database fixtures; does not prove upstream completeness |
| M485 | Add NS/PRE_MATCH to individual preview selector; regression test | PR #462, CI 51531455677, 734 passed |
| M486 | First production activation attempt | Run 51532286095 failed community DB readiness; rollback POST 200 but confirmation initially failed |
| M487 | Individual automated release database migration | Branch codex/media-m487-individual-auto-release, commit fd0db0646348371642e88d462bed362ff178b4f4; source CI 51532730359 passed but SQL migration NOT applied or database-rehearsed; application integration pending |
| M488 | Reconcile production after rollback | Run 51538760077 passed; previous active version and chat readiness verified |
| M489 | Reuse immutable prepared version, stabilization and extended rollback observation, full gates | Run 51539005163 passed; active version b4ef325c-47b5-4e61-b9ac-e133c0ae64fe |
| M490 | Central progress checkpoint | This document |
| M491 | Automatic individual match publication and eligible social release | 0080 applied once; source 75d67a3; activation 52505327929 successful |
| M492 | Read-only production editorial follow-through | Initial evidence workflow; no application release or production configuration changes |

## Historical M491 implementation plan (completed and deployed)

Continue the M487 branch based on the now-live M485 source. First inspect migration 0079 and validate SQL syntax/constraints with a database rehearsal, not just static CI. Implement individual release path with separate policy `factsport-match-auto-release-v1` and `factsport-match-social-v1`. Keep daily behavior compatible. Concrete files:
- `db/migrations/0079_factsport_scheduled_match_editorial_release.sql` (committed, not applied)
- `app/api/internal/editorial-ai/generate/route.ts`: new scheduler-only individual policy marker on source and first revision, validated facts, exact subject/slug, no operator/backlog release. Preserve daily policy and budget/subject isolation.
- `lib/media/automatic-daily-editorial.ts`: share or extend existing strict publish transaction; verify matching run, unchanged first revision, body hash, claims, generated hero integrity and public policy. Restrict individual eligibility to match UUID and matching task/slug. Handle cover failure without another paid text generation; bound any recovery to fresh, explicitly marked drafts.
- `lib/media/queue-published-article-shares.ts`: distinct system attestation for news_article and existing daily kinds; preserve channel route opt-in, idempotency and distinct captions.
- `app/api/internal/social/claim/route.ts` and `app/api/internal/social/deliver/route.ts`: recheck both daily and match system attestation, exact revision and route, no weakening of manual confirmation/private boundary.
- Tests: daily release, social release boundary, claim/deliver, negative cases, stale/edited draft, disabled channel, duplicate and unknown outcome, migration rehearsal. Inspect any other consumers of policy strings and release views.
- Ensure compatibility of new schema with current deployed app before migrating. Apply only reviewed migration with exact receipts, then deploy exact tested source with production binding parity, all acceptance gates, rollback. Do not apply migration until full integration and migration rehearsal pass.

## Remaining ordered work — M492 onward

1. Verify natural scheduled individual match preview and analysis website publication and eligible news summary distribution after M491; do not regenerate historic subjects. Start with read-only receipts and candidate eligibility from existing production routes. Record absence of evidence as unverified, not failure or proof of success.
2. Verify morning/daily roundup on next eligible matchday; distinguish empty data from skipped slot, investigate feed completeness and scheduler narrow time windows. Avoid fabricated articles. Review broader competition eligibility (Championship excluded from current editorial allowlist; do not silently expand).
3. Resolve active Facebook article unknown-result delivery without blind replay. Verify new deliveries only; Telegram article summary/link already verified.
4. Recover missing legacy hero/team artwork (last audit: hero 8/16, team1 and team2 23/29); preserve original dates and optional metadata.
5. Premium homepage enhancements, match and tournament stats where meaningful; preserve verified goals/assists/player performance and avoid duplicate sections.
6. Production naming inventory and migration: Worker, Hyperdrive, R2, Azure Logic Apps/functions, storage, DB, CI workflows, scheduler endpoints, monitoring. Proposed names factsport-production or factsport-prod-<function>; maintain genuine staging/test separation. Map names, IDs, domains, bindings, callers, schedules, secret references, rollback; do not disclose values. Inventory source has 19 Wrangler configs and numerous Azure definitions. Physical rename may require replacement and controlled cutover; never duplicate schedules or sends. No physical rename yet.
7. Final end-to-end live acceptance and update this record.

## Known limitations

- Exact cause of intermittent editorial/community readiness failures remains unknown; M491 activation retry passed, not proof of a permanent fix.
- Dec 23–25 absence of database fixtures is not independent proof of complete sports feed.
- Migration 0080 and application integration are deployed; normal scheduled publication and social delivery still need evidence.
- Historical unknown provider results are not evidence of non-delivery; do not replay.
- Main/application branch divergence remains; use exact source tags and guarded workflows.
- Record every subsequent checkpoint here with timestamp, source/PR, CI/deployment IDs, verified active version, blockers and next executable task.

## M492 execution boundaries

Use existing production endpoints first; no additional diagnostic Worker, migration, forced generation, old delivery replay, or production routing changes. Capture receipt-only generation summaries and dry-run candidate counts, public fixture samples, public news and safe community/social readiness. Private social delivery ledger and artwork recovery require verified existing access and provenance; a healthy dispatcher is not proof of a Facebook send. Verify current upstream fixture inventory before treating an empty database day as a feed defect. Do not expand editorial competition scope or enable X1/X2 without owner approval. Record confirmed issues, then implement bounded fixes with exact-source CI and the established release method.

## M492 live evidence and source fix — 2026-12-29

- Read-only [run 52624394582](https://github.com/MketyDigital/Factsport/actions/runs/52624394582) passed and reconfirmed M491 production before and after observations. Evidence artifact 18186903762. No additional Worker, migration, generation or delivery.
- Scheduler receipts show recent preview failures at 05:00 UTC Dec 26–29 (including provider HTTP 503 and generic job failures); analysis Dec 29 21:00 UTC stopped because source facts changed during generation; roundup Dec 26–28 includes schema/claim-validation and generic job failures. These are recorded outcomes, not proof of their underlying causes. Do not replay old subjects.
- Dry-run at 22:09 UTC Dec 29: morning no candidate (same-day receipt already exists); individual preview and analysis each one eligible source; evening roundup five coverage fixtures. Community DB readiness, capture and dispatcher passed. Public sampled leagues returned HTTP 200; Premier League and Championship returned nearby fixtures. The sample is not proof of upstream completeness, and Championship remains outside approved editorial scope.
- Confirmed source defect: the editorial route uses newsroom-v8 but both AI adapters applied the explicit 4096-token newsroom output budget only to v7. Source PR #471, commit 3d2da4961465abbaeb331d012ebbc69c1495b0be restores v8 settings without relaxing validation or retrying provider calls. [CI 52624699391](https://github.com/MketyDigital/Factsport/actions/runs/52624699391) passed 736/736 tests, typecheck and Vinext build. Candidate release uses the established code-only upload/activation and full health gates; no migration. It is not yet the active baseline until activation evidence passes.
- Next: verify new natural scheduled generations and publication/provider receipts after release. Private Facebook unknown-result reconciliation and legacy artwork provenance still require access; dispatcher readiness is not proof of publication. Do not change routes or send historical posts. The source-freshness rejection and provider availability require further evidence, not bypasses.

## M493 — 2026-12-30

- Source PR #473, exact candidate `d6306bcf84dd731581e132c965b3ba32b9ce274b` based on M492. First CI run 52645567856 found a TypeScript annotation issue; corrected and final [CI 52646051110](https://github.com/MketyDigital/Factsport/actions/runs/52646051110) passed 741/741 tests, typecheck and Vinext build.
- Fixes: one retry only on the read-only source selection/enrichment race; compare unchanged complete football projection while permitting only forward ingestion bookkeeping and an uncited refresh timestamp, retain exact original snapshot fingerprint, refuse changes to cited timestamps, score, kickoff, verification, coverage or other facts. Existing saved-draft recovery stays strict. This addresses a plausible refresh race; prior failure root cause not independently proven. Roundup prompt now matches exact result count while preserving validator and reference rules.
- Existing authenticated editorial receipt-only response now distinguishes saved drafts, publication timestamps and social eligibility. Existing social claim route accepts the exact receiptOnly command using the existing dispatcher credential, fixed public article scope, 14-day aggregate read-only SQL and a bounded result; it never claims or sends. Record sanitized attempt codes and receipt counts, not credentials, post IDs or content. No new Worker, migrations or configuration.
- Code-only release follows M492 workflow, exact source and binding parity, existing essential and browser gates, new receipt-route checks, rollback to M492. Pending until actual successful release receipt. Facebook provider error and historical artwork recovery remain open; never replay historical unknown outcomes or relax article evidence.

## M494 — 2026-12-30

- M493 live receipts identify two historical Buffer Facebook article failures (Dec 17 morning, Dec 22 evening) with attempt error `buffer_post_id_missing`, one handoff each, zero confirmed provider IDs. Telegram Dec 22 evening completed with one provider ID. Dec 22 roundup was published with automatic release. Dec 29 22:40 roundup stopped before article creation on source-freshness validation; that occurred before M493 activation. Do not rerun historic subjects.
- Official Buffer API error handling and PostActionPayload reference (https://developers.buffer.com/guides/error-handling.html and https://developers.buffer.com/reference.html) document concrete mutation errors implementing the MutationError interface. Existing parser recognized only a literal MutationError. M494 PR #475, exact candidate `24980591ea4b20ef78e4a85f778cb0b0104cf9f4`, classifies documented explicit rejections and preserves unknown outcomes for ambiguous errors; no raw provider messages, no blind replay, no success criterion or channel/routing changes. Source CI [52648378640](https://github.com/MketyDigital/Factsport/actions/runs/52648378640) passed 742/742 tests, typecheck and build. This corrects a confirmed parsing defect, not proof that either historical response was a particular rejection or that Facebook delivery is repaired.
- Code-only release via established M493 workflow. Optional read-only historical provider lookup checks exact configured channel identity against existing Buffer organization credentials and limits searches to specific old article URLs and bounded date windows. It skips if exact plan/credentials are unavailable. No provider mutation or ledger updates; absent matches are not proof of non-delivery. Record actual release and history observations before further actions.
- Remaining: verify normal post-M493 editorial publication; resolve provider delivery once exact evidence is available, then artwork recovery, fixture coverage, frontend/statistics, database reliability and final acceptance. Do not enable X1/X2 or rename live infrastructure as a side effect.
