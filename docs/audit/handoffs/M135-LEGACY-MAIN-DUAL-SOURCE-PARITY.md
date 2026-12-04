# M135 — Legacy `main` dual-source match ingestion parity

Date: 2026-12-04  
Scope: read-only comparison of the actual `main` branch implementation with the current V2 staging branch. No provider IDs were linked and no database, Azure, Cloudflare, or production resources were changed.

## Legacy `main` behavior verified from source

### Fixture coverage

- `.github/workflows/schedule.yml` ran every 12 hours and invoked `scripts/sync-gh.js` followed by `scripts/fetch-espn-cups.js`.
- `scripts/sync-gh.js` used football-data.org as the broad fixture source for PL, PD, BL1, SA, FL1, CL, EC, and WC. It fetched a date window from three days before to 35 days after the current date, preserved selected rich match fields, and included rate-limit backoff.
- `scripts/fetch-espn-cups.js` added ESPN tournament/cup fixtures that were not supplied through the same football-data.org fixture path. It used ESPN event IDs as both `api_id` and `espn_id` for those direct imports.
- The old schedule was not just a single-provider ESPN import. football-data.org was the main free-tier fixture feed; ESPN supplied additional competition coverage.

### Linking football-data.org fixtures to ESPN

- `.github/workflows/matchmaker.yml` invoked `/api/matchmaker` at 06:00 and 12:00 UTC.
- `app/api/matchmaker/route.ts` read matches from two days before through five days ahead, fetched ESPN scoreboards by league, normalized a large set of team names and aliases, and used edit-distance/name checks with a 48-hour kickoff tolerance. It prevented reusing an ESPN event for a different fixture in the same run and updated `espn_id` while retaining the database match row ID.
- The legacy linker was permissive: its wide time window and fuzzy aliases could produce wrong pairings; it was not a proof of match identity. It also authenticated the scheduled endpoint with a query-string key.

### Scores, status, detail and final verification

- `app/api/live/route.ts` fetched ESPN scoreboard and summary/detail data for matches with an `espn_id`. ESPN supplied live status, score, display clock, match events, stats, lineups and other rich details.
- `app/api/sync-fd/route.ts` used football-data.org match results to update unlinked fixtures, including live statuses and finished scores. For ESPN-linked records it primarily used football-data.org as a final-score/status verification path, rather than replacing ESPN live scores. The route also refreshed standings, preferring football-data.org and falling back to ESPN when the FD table was missing.
- The legacy implementation had correctness hazards that must not be copied: unfinished FD scores defaulted to `0`; cup ESPN imports also populated `api_id`, while the live route treated `api_id` as evidence a match was FD-tracked; matchmaker fuzzy matching used a 48-hour window; live state deduplication used an isolate-local `Map`; standings refresh deleted then inserted rows non-atomically; and the matchmaker workflow placed its secret in the query string.
- `app/api/match-data/route.ts` served database snapshots with status-dependent shared cache lifetimes: five seconds for live, 60 seconds for scheduled, and 3600 seconds for finished matches. Its same-origin Referer/Fetch-Site check was not reliable authentication.

### Fast browser live reads

- `app/utils/liveFetcher.ts` called `https://live-api.factsport.com/?espn_id=...` and deduplicated in-flight requests in the browser.
- `app/providers/MatchLiveProvider.tsx` polled immediately on mount, then every three seconds for live matches and every 60 seconds for other unfinished ESPN-linked matches. Finished matches stopped polling.
- This viewer path was distinct from the background `/api/live` writer. The browser read path and database ingestion were complementary systems.

## Current V2 parity and implementation state

| Behavior | Legacy `main` | V2 branch now | Gap before real dual-source sync |
|---|---|---|---|
| Main schedule ingestion | football-data.org broad fixtures plus ESPN cup imports | Cloudflare staging worker imports six football-data.org competitions, schedule-only | Add remaining supported FD competitions and an ESPN competition/fixture source for verified coverage gaps |
| ESPN fixture matching | Scheduled fuzzy matchmaker, writes `espn_id` | Conservative ESPN candidate preview, reader role, zero writes | Implement durable, collision-safe matching and retain unresolved/ambiguous fixtures for review |
| ESPN linked live updates | Background ESPN scoreboard/detail writer | Read-only score parity preview; no ESPN score writer | Add isolated ESPN writer and status/score/event update job |
| Unlinked football-data live updates | `/api/sync-fd` fallback | Schedule importer deliberately has no score/status write permission | Add a separate FD score/status/final-check writer and preserve unmatched live fallback |
| Final-score checks | FD checks final scores including linked records | No active FD final-score writer | Add explicit result verification, discrepancy recording and non-regression behavior |
| Standings | FD first, ESPN fallback; destructive delete/insert | No V2 standings ingestion shown in this staging path | Implement validated, atomic standings refresh and season/group identity |
| Fast viewer reads | External ESPN worker, 3s live / 60s upcoming / 3600s finished; DB route also existed | Same-origin canonical-match route uses ESPN directly, same TTLs; stored PostgreSQL snapshot fallback | Confirm linked match feed and source freshness after writers are implemented |
| Orchestration | Multiple GitHub schedules and legacy routes | Disabled Logic App design-only healthcheck; schedule worker has Cloudflare cron | Move ingestion schedules to a single Logic Apps owner after endpoints are ready; remove/disable duplicate Cloudflare cron at cutover |

## V2 implementation sequence implied by the verified parity

1. Keep the current fixture importer explicitly schedule-only and expand supported competition coverage from the approved free-tier/provider configuration.
2. Build the ESPN fixture coverage importer for competitions unavailable from the FD tier. Match provider events to canonical V2 match IDs; never create duplicates from a preview candidate alone.
3. Build the durable ESPN reconciliation and score writer. ESPN owns live values when linked, including FD-origin fixtures; updates preserve the canonical match ID and prediction foreign keys.
4. Build the football-data.org live fallback for genuinely unmatched fixtures, plus finished-result verification for FD-origin fixtures whether or not ESPN is linked. Avoid score defaults when the provider has not supplied a valid score.
5. Record provider observations, match linkage confidence, freshness and final-score discrepancies. Reject ambiguous mappings, stale regressions and status transitions that conflict with a verified terminal result.
6. Implement standings refresh with validation and an atomic replace/upsert boundary before the current table is changed.
7. Have one disabled-by-default Logic App orchestrate the distinct staging jobs sequentially with secure Authorization headers, bounded retry/backoff and per-job run receipts. Keep viewer polling outside Logic Apps and database writers.
8. Verify one staging execution per job and prove the duplicate Cloudflare schedule trigger is disabled before enabling the Logic App schedule. Production remains paused until separately approved.

## Sources checked

Actual GitHub `main` files fetched and read: `.github/workflows/schedule.yml`, `.github/workflows/matchmaker.yml`, `scripts/sync-gh.js`, `scripts/fetch-espn-cups.js`, `app/api/matchmaker/route.ts`, `app/api/sync-fd/route.ts`, `app/api/live/route.ts`, `app/api/match-data/route.ts`, `app/utils/liveFetcher.ts`, `app/providers/MatchLiveProvider.tsx`, and `app/lib/matchService.ts`.

V2 sources checked locally: `workers/factsport-schedule-sync.mjs`, `workers/factsport-espn-reconciliation-preview.mjs`, `workers/factsport-espn-score-preview.mjs`, `app/api/media/live/matches/[id]/route.ts`, the corresponding Wrangler configurations, and the existing disabled Logic Apps templates.

## Verification boundary

This is source parity evidence only. It does not claim that V2 currently imports ESPN-only fixtures, links matches, writes ESPN live scores, applies FD live fallback, verifies final scores, refreshes standings, or runs ingestion through Logic Apps. Current staging remains schedule-only plus read-only ESPN previews. No production data or schedules were touched.
