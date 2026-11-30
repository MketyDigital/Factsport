# M110 — Match browser uses the canonical V2 live reader

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** source change prepared; exact-head build, CI and staging acceptance are still open.

## Finding

`app/components/MatchesClientView.tsx` still polled `https://live-api.factsport.com/?espn_id=…` directly for each live fixture. That bypassed the V2 same-origin reader and preserved a runtime dependency on the former external Worker despite the V2 fast-read and no-D1 boundaries documented in M68–M71 and M77.

## Change

- Match browser refresh now uses `fetchLiveMatchDeduplicated` with the canonical match UUID. That utility calls `/api/media/live/matches/{id}`, uses its explicit `NEXT_PUBLIC_FACTSPORT_FAST_LIVE_BACKEND=postgres` gate, rejects missing/invalid canonical IDs, and never falls back to the old external Worker.
- Stale PostgreSQL fallback payloads remain ignored, so an ESPN outage or local pipeline failure will not overwrite a newer live view with an older score snapshot.
- The existing 8-second list refresh cadence, visibility handling and one-refresh-at-a-time behavior remain in place.
- When the V2 fast-live flag is off, the list retains its server-provided snapshot rather than silently contacting the legacy Worker. The backend binding and browser flag must agree on protected staging before live freshness is claimed.

## Verification and release limits

- Exact source head `f0908a47fa5bfe8b0d1085d45d299295b52b1632` passed the engine regression suite and TypeScript in isolated verification [46387194290](https://github.com/MketyDigital/Factsport/actions/runs/46387194290), the native Worker build [46387194429](https://github.com/MketyDigital/Factsport/actions/runs/46387194429), and protected Cloudflare staging deploy/deny-by-default checks [46387194454](https://github.com/MketyDigital/Factsport/actions/runs/46387194454).
- `git diff --check` passed locally. The pipeline does not prove browser polling against a real live fixture, exact binding/flag agreement, cache behavior under load, 3-second match-detail freshness or full UI/mobile acceptance. No production deploy, database write, DNS change, D1 operation or billing change was performed.
- Protected staging must prove the feature flag/binding pair, canonical UUID requests, fresh ESPN response, stale fallback behavior, and cache/load budget with representative live fixtures. The old Worker may remain deployed for the current live product until an approved cutover; this change only removes the V2 browser's direct dependency.
- Rollback: revert this source commit. Do not restore a cross-origin client URL as a runtime workaround; if the V2 path is unavailable, the page should keep the last canonical snapshot and surface monitoring/acceptance gaps.

## Status

**INVENTORIED / SOURCE PREPARED** — runtime live-data freshness and cutover are not verified.
