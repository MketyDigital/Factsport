# ESPN fixture reconciliation — safe v2 groundwork

**Branch:** `refactor/factsport-v2` only. **Status:** conservative match-candidate generation, protected ESPN live writer, and ESPN-only scheduled-cup importer source exist; live-writer preview still fails and cup fixture preview/privilege grant remain pending. No ESPN links or live values were written.

**2026-12-04 update:** A separate `factsport_v2_espn_writer` Worker implementation now exists at `workers/factsport-espn-live-sync.mjs`. It defaults to dry-run unless `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED=1`; it has no Cron binding. It automatically proposes only exact, same-order, one-to-one team/competition links within the three-hour kickoff window and checks that an ESPN event ID is not already used. The first staging dry run returned Cloudflare 1101 after deployment propagation; no link or live data writes occurred. See M136 for the error trace and next step.

The 2026-12-04 follow-up adds a separate no-Cron importer for the full 26-competition ESPN map verified against legacy `main`. It checks football-data fixtures before inserting a row, holds ambiguous/unique matches for the existing linker, skips non-scheduled and legacy fake-match categories, uses `api_id=NULL`, and never includes score or settlement fields in its insert. A temporary admin worker is scoped to grant only `INSERT(espn_id)` to the existing staging schedule role. This import path is not accepted until that privilege check and a read-only 26-feed staging preview pass.

## Existing behavior audited

- `app/providers/MatchLiveProvider.tsx` polls an individual ESPN match every **3 seconds while live**, and every 60 seconds before kickoff. It consumes the separate `https://live-api.factsport.com/?espn_id=...` endpoint.
- `app/utils/liveFetcher.ts` deduplicates in-flight browser requests per ESPN ID; it does not provide durable cross-isolate caching.
- `app/api/live/route.ts` is the legacy batch updater. It authenticates with `CRON_KEY`, reads/writes Supabase using the service-role key, fetches ESPN scoreboard data per active league and then fetches per-match ESPN detail. Its in-memory `Map` is isolate-local and not a durable idempotency mechanism. It also fires social side effects directly.
- `.github/workflows/matchmaker.yml` calls the **production** `factsport.com/api/matchmaker` twice daily. This is legacy production behavior and is deliberately not changed.
- The v2 schedule importer uses a distinct restricted writer that cannot update `espn_id`, scores, or delete matches. It must not be reused for ESPN score writes.

## Safe implementation added

`lib/ingestion/factsport-espn-reconciliation.mjs` parses ESPN scoreboard events and produces a candidate fixture only when:
1. The ESPN event ID, date and home/away competitors are valid.
2. League and home/away order match.
3. Team names match after conservative Unicode/punctuation normalization and removal of standalone FC/CF tokens.
4. Kickoff differs by no more than three hours.
5. The fixture is a football-data-owned, unsettled schedule row in an allowed pre-match/schedule status.
6. Exactly one unlinked fixture qualifies.

Zero candidates return `no_match`; multiple candidates return `ambiguous`. The helper never mutates records or writes an ESPN ID. It reads scoreboard status from the ESPN event-level `status` object, and rejects non-football-data rows, already-linked rows, settled rows, and disallowed statuses. Scores remain nullable rather than defaulting missing provider values to zero. Unit tests cover ambiguity, reversed teams, wrong league, stale kickoff and malformed payloads.

## Why this is not yet live-score parity

A safe v2 ESPN score writer still needs a **separate least-privilege PostgreSQL role and Hyperdrive**. It should be able to update only ESPN-owned live fields on explicitly linked rows, and must not change schedule identity, settlement, points, or account tables. The existing schedule writer must remain schedule-only; the app reader remains read-only.

Before activating that worker:
- Provision and verify the score-writer role's column-level grants and negative permissions.
- Build a reviewable reconciliation report from real scoreboard events; automatically link only unique candidates and retain an audit trail.
- Define score/status ownership rules for postponed, abandoned, extra-time, penalties, corrections and provider outages.
- Use durable `job_runs`/version guards or an equivalent idempotency design; the current legacy in-memory cache is insufficient.
- Preserve the current 3-second live UI polling contract without making a 3-second full-league ESPN request storm. Separate live match detail fetch from schedule refresh and apply bounded provider request concurrency.
- Port social side effects behind an idempotent outbox rather than calling social routes before database commit.
- Add staging-only canary tests comparing ESPN events with saved v2 rows before considering production parity.

## Explicit non-actions

No production Supabase writes, production ESPN endpoint or GitHub schedule changes, production DNS, main-branch commits, prize settlement changes, or Azure Logic App activation. This document does not authorize any of them.


## Staging preview evidence — 2026-11-05

The protected, ephemeral, read-only preview workflow [run 42050234345](https://github.com/MketyDigital/Factsport/actions/runs/42050234345) completed successfully against the dedicated ESPN Hyperdrive. For the prior one day through the next three days it scanned **43** eligible schedule fixtures and normalized **57** ESPN scoreboard events. It returned **18 unique candidate links**, **0 ambiguous candidates**, and **39 no-match events**. The candidate list is in the GitHub Actions run summary.

This was strictly a dry run: `writesPerformed=0`; no ESPN IDs or scores were saved. The temporary preview Worker was removed after the run. The 18 candidates still require review/approval before a separate linking operation.


## 2026-11-06 privilege correction

The reconciliation preview is a SELECT-only operation and now binds the existing read-only `factsport_v2_reader` Hyperdrive (`factsport-v2-runtime-postgres`, ID `895cca...`) rather than the ESPN score-writer Hyperdrive. The score-writer identity remains reserved for a future reviewed live-field updater. The workflow verifies the exact read-only runtime resource and database role before deploying the temporary preview. This avoids giving a dry-run report write-capable credentials.


### Read-only preview rerun — 2026-11-06

After switching the preview to the read-only runtime Hyperdrive, workflow [42260972600](https://github.com/MketyDigital/Factsport/actions/runs/42260972600) passed. It scanned 48 staging fixtures, normalized 48 ESPN events, returned 20 unique candidates, zero ambiguous candidates and 28 no-match events. The preview was protected by an ephemeral token and deleted after completion. It performed zero database writes. These 20 candidate links still require review before any linking operation.
