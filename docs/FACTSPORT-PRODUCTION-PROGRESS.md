# Factsport production progress and resume checkpoint

Last checkpoint: M490 — 2026-12-24, after successful M489 production activation.
This is the central continuation record. Update it at every milestone, including failed attempts, exact source and deployment identities, verification receipts, remaining risks and next executable steps. Do not mark a change deployed merely because it was committed or tested. Do not record secrets, tokens, private connection strings or provider credentials.

## Current verified production baseline

- Worker: `factsport-v2-staging` (historical name; serving production).
- Active Cloudflare version: `b4ef325c-47b5-4e61-b9ac-e133c0ae64fe`.
- Application source: `495a562f590f284410bf06e56d399fee821c4219`, branch `codex/media-m485-preview-status`, PR #462 (open).
- Release workflow commit: `21a6671af5cada617c0528d704c033bd994c9c5c`; successful run [51539005163](https://github.com/MketyDigital/Factsport/actions/runs/51539005163), job 159283089971.
- Source CI: [51531455677](https://github.com/MketyDigital/Factsport/actions/runs/51531455677), 734/734 tests passed.
- Previous rollback version: `4f7c71a9-9c20-44c4-a1ff-13e350ccddfb`.
- Main is operational workflow/documentation history and is NOT the active application source. Branch application changes from the exact active source; avoid merging divergent main blindly.
- Community database, social capture, dispatcher, editorial scheduler, match and news reads, competition leaders and browser acceptance passed.

## M491 release preflight (not deployed)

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

## Immediate resume task — M491

Continue the M487 branch based on the now-live M485 source. First inspect migration 0079 and validate SQL syntax/constraints with a database rehearsal, not just static CI. Implement individual release path with separate policy `factsport-match-auto-release-v1` and `factsport-match-social-v1`. Keep daily behavior compatible. Concrete files:
- `db/migrations/0079_factsport_scheduled_match_editorial_release.sql` (committed, not applied)
- `app/api/internal/editorial-ai/generate/route.ts`: new scheduler-only individual policy marker on source and first revision, validated facts, exact subject/slug, no operator/backlog release. Preserve daily policy and budget/subject isolation.
- `lib/media/automatic-daily-editorial.ts`: share or extend existing strict publish transaction; verify matching run, unchanged first revision, body hash, claims, generated hero integrity and public policy. Restrict individual eligibility to match UUID and matching task/slug. Handle cover failure without another paid text generation; bound any recovery to fresh, explicitly marked drafts.
- `lib/media/queue-published-article-shares.ts`: distinct system attestation for news_article and existing daily kinds; preserve channel route opt-in, idempotency and distinct captions.
- `app/api/internal/social/claim/route.ts` and `app/api/internal/social/deliver/route.ts`: recheck both daily and match system attestation, exact revision and route, no weakening of manual confirmation/private boundary.
- Tests: daily release, social release boundary, claim/deliver, negative cases, stale/edited draft, disabled channel, duplicate and unknown outcome, migration rehearsal. Inspect any other consumers of policy strings and release views.
- Ensure compatibility of new schema with current deployed app before migrating. Apply only reviewed migration with exact receipts, then deploy exact tested source with production binding parity, all acceptance gates, rollback. Do not apply migration until full integration and migration rehearsal pass.

## Remaining ordered work

1. Individual match preview and analysis automatic website publication and eligible news summary distribution (M487/M491).
2. Verify morning/daily roundup on next eligible matchday; distinguish empty data from skipped slot, investigate feed completeness and scheduler narrow time windows. Avoid fabricated articles. Review broader competition eligibility (Championship excluded from current editorial allowlist; do not silently expand).
3. Resolve active Facebook article unknown-result delivery without blind replay. Verify new deliveries only; Telegram article summary/link already verified.
4. Recover missing legacy hero/team artwork (last audit: hero 8/16, team1 and team2 23/29); preserve original dates and optional metadata.
5. Premium homepage enhancements, match and tournament stats where meaningful; preserve verified goals/assists/player performance and avoid duplicate sections.
6. Production naming inventory and migration: Worker, Hyperdrive, R2, Azure Logic Apps/functions, storage, DB, CI workflows, scheduler endpoints, monitoring. Proposed names factsport-production or factsport-prod-<function>; maintain genuine staging/test separation. Map names, IDs, domains, bindings, callers, schedules, secret references, rollback; do not disclose values. Inventory source has 19 Wrangler configs and numerous Azure definitions. Physical rename may require replacement and controlled cutover; never duplicate schedules or sends. No physical rename yet.
7. Final end-to-end live acceptance and update this record.

## Known limitations

- Exact cause of first candidate community readiness failure not established; successful retry proves current candidate passed, not that original cause is understood.
- Dec 23–25 absence of database fixtures is not independent proof of complete sports feed.
- Individual automatic publishing migration still incomplete and unapplied.
- Historical unknown provider results are not evidence of non-delivery; do not replay.
- Main/application branch divergence remains; use exact source tags and guarded workflows.
- Record every subsequent checkpoint here with timestamp, source/PR, CI/deployment IDs, verified active version, blockers and next executable task.
