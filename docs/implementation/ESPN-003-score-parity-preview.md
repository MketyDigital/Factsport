# ESPN live-score parity preview — read-only v2 step

**Branch:** `refactor/factsport-v2` only. **Status:** legacy read-only parity preview remains separate; the dedicated live-sync writer's protected staging dry run now passes with writes disabled. Active live-score, detail and final-state parity still require representative live fixtures.

**2026-12-04 update:** `workers/factsport-espn-live-sync.mjs` now reads linked fixtures through the dedicated ESPN writer Hyperdrive, applies ESPN status/score updates only for exact linked event IDs, and records rich ESPN match events and stats when available. Final-score disagreements are held for review; missing scores stay null; final states cannot regress. The Worker has no Cron, and its write gate is off unless `FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED=1` is explicitly provisioned. Staging deployment succeeded with writes disabled, but protected requests returned Cloudflare 1101 after earlier 1042 propagation responses; no database writes occurred. A guarded outer handler and runtime tail diagnostics are in the current rerun.

## Scope

- Reads only already-linked, football-data-owned fixtures in the staging database.
- Uses the read-only `factsport_v2_reader` Hyperdrive and verifies the exact database and role identity before querying.
- Fetches ESPN scoreboard data with a concurrency ceiling of three provider requests.
- Compares linked fixture status and available score values by exact ESPN event ID.
- Treats missing provider scores as unknown; it never converts them to zero.
- The parity preview reports proposed differences only. It contains no SQL INSERT, UPDATE, DELETE, linking, settlement, or social side-effect path.

## Safety boundaries

- It does not inspect or link the 18 unapproved reconciliation candidates.
- Rows with `points_distributed=true` are excluded.
- It does not change the existing browser 3-second live polling behavior.
- It does not deploy a persistent Worker, configure Cron, touch production DNS, or modify `main`.
- The endpoint is protected by a short-lived bearer token when deployed for a future read-only preview.

## Verification

The v2 native vinext CI now runs the score parity helper tests and validates the Worker module syntax. The next operational step is a protected staging preview against already-linked rows; no score-writing worker or scheduled refresh is authorized by this implementation.


## 2026-11-06 least-privilege correction

The score-parity preview worker now verifies `factsport_v2_reader` and is configured to use the read-only runtime Hyperdrive (`895cca...`). It no longer connects through the ESPN writer identity. The dedicated ESPN writer remains reserved for a separate score-writing worker after its transaction, idempotency and parity gates pass.

## Protected live-sync writer preview — 2026-12-05

The separate writer at `workers/factsport-espn-live-sync.mjs` now uses fixed allowlists for status and competition filters; parameterized SQL array filters caused Cloudflare 1101 in this Worker. The protected preview passed on branch commit `8554bbbfac6058ed08b6205bb3f66120f5e5a5a6`: exact staging identity `factsport_v2/factsport_v2_espn_writer`, 48 eligible fixtures across 16 competitions, 21 proposed unique fixture links, zero score/status or detail changes, zero review cases, and zero writes. GitHub Actions run [47487851107](https://github.com/MketyDigital/Factsport/actions/runs/47487851107) deleted the temporary Worker after the preview.

This proves staging query, provider-fetch and conservative candidate-planning paths for the sampled fixtures. It does not prove live score propagation because no linked live ESPN event appeared in the sampled window. The 21 proposed links remain unapplied; no live values were saved. Next: review and separately stage those links, then exercise representative LIVE/HT/FT updates, corrections, final-score disagreements and idempotent replays before enabling the Logic App.


## Staging link write and replay update — 2026-12-05

The separate protected live-sync writer subsequently passed its preflight and applied 21 one-to-one ESPN fixture links in staging. It updated 21 match rows (42 SQL write operations in the response) and one existing finished-match detail payload. The write run's `scoreUpdates` counter combined status and numeric score changes at that time; it should not be read as 21 numeric score changes. The preview workflow and Worker now expose distinct status-transition and score-value counters.

The worker was returned to read-only mode. Protected run [47498922971](https://github.com/MketyDigital/Factsport/actions/runs/47498922971) and its 09:16 UTC rerun reported zero proposed links, status changes, score-value changes, detail changes, review cases, or writes. The first replay had reported a false detail difference due to JSONB key ordering; canonical JSON comparison fixed it. The 21 link mappings and detail update therefore replay cleanly for the sampled staging rows. The run also passed all 346 engine tests and confirmed temporary Worker cleanup.

The run had no changing linked LIVE/HT fixture, so score progression, halftime transitions, corrections and finished-score disagreement receipts still need a representative fixture. The 129 ESPN-only cup rows remain uninserted. Logic Apps remains disabled and no production cutover has occurred.


## End-to-end staging sync smoke — 2026-12-05

Protected workflow [47571680564](https://github.com/MketyDigital/Factsport/actions/runs/47571680564) exercised a current ESPN sample against the staging writer. It proposed two exact-kickoff fixture links, 9 status changes, 8 score-value changes and 9 detail changes, with zero review cases or provider errors. The guarded write then applied two links and the refreshed staging values; its response reported 11 status transitions, 10 numeric score-value changes, 9 detail updates and 13 write operations. The immediate read-only replay passed with zero proposed changes or writes. All 346 engine tests and isolated verification [47571680707](https://github.com/MketyDigital/Factsport/actions/runs/47571680707) passed. This establishes a working staging sync path. Logic Apps remains disabled until the Azure workflow can be deployed and the duplicate Cloudflare triggers retired; no production schedule has changed.
