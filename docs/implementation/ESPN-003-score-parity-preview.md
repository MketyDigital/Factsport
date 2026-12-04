# ESPN live-score parity preview — read-only v2 step

**Branch:** `refactor/factsport-v2` only. **Status:** read-only parity preview plus a separate writer implementation; the writer was deployed temporarily with writes disabled, but its protected preview failed with Cloudflare 1101 and remains unaccepted.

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
