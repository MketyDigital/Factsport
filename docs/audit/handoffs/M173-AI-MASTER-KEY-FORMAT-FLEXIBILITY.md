# M173 — AI credential master-key format flexibility

Date: 2026-12-08  
Branch: `refactor/factsport-v2`  
Baseline: `d998b7073dbceae2696d97833c83b65b60511d0f`

## Scope

Allow the configured `FACTSPORT_AI_CREDENTIALS_MASTER_KEY` value to work without requiring a particular encoding, and keep malformed-format handling from blocking the Media staging deploy.

## Changes

- The manual staging workflow injects the configured non-empty value as supplied and no longer warns or omits it because it is not base64url, base64, or hex.
- Existing supported 32-byte encodings are still decoded to the same key bytes, preserving ciphertext compatibility.
- Other non-empty values are deterministically converted from their exact UTF-8 text to 32-byte AES key material with Web Crypto SHA-256.
- The runtime no longer trims a configured value before derivation. Empty or whitespace-only configuration remains unavailable; deployment itself continues.
- No schema change was needed; credential `key_version` and migration chain remain unchanged.

## Verification

- Focused key/crypto tests: 11/11 passed.
- Full engine suite: 436/436 passed.
- `npm run typecheck`: passed.
- `git diff --check`: passed.
- Guarded staging migration run `48072146015`: success; migration version 0060 applied to `factsport_v2`, 61 migrations present (0–60), connected as `mketydbadmin`, and the temporary migration Worker was deleted.
- Exact-head isolated verification `48074658269` and native Vinext build `48074658358` passed on code head `9653cd541029a9f151916bd1c8aaf451f8978fa0`; the full engine suite passed 436/436 and typecheck passed.
- Consolidated protected app staging workflow [#1534](https://github.com/MketyDigital/Factsport/actions/runs/48075047741) succeeded on that exact code head. The configured AI master secret was included without an encoding-format gate. The read-only `factsport_v2` preflight passed as `factsport_v2_reader` with TLS and expected database confirmed; protected PostgreSQL pages/routes and deny-by-default checks passed. The Entra start/PKCE redirect and callback state-validation fail-closed check passed. Browser audit captured 40 page/viewport states with 0 serious axe findings; [review artifact](https://github.com/MketyDigital/Factsport/actions/runs/48075047741/artifacts/16175475071).
- Staging sports-data diagnostics remain a blocker: 354 matches across 6 competitions and 1 provider; 0 live, 21 finished, 345 match rows older than 24 hours, and 217 overdue scheduled matches all lack ESPN linkage. `source_updated_at` records match-row writes, not provider polling receipts. The staging pages render, but this does not prove current provider-feed freshness or match lifecycle coverage.

## Operational boundaries and remaining work

- The value must remain stable across deployments so saved ciphertext can still be decrypted.
- If no value is configured, app deployment proceeds, but admins cannot save encrypted provider credentials.
- Provider API keys remain admin-entered and are not added to GitHub Actions secrets by this change.
- No production deployment, provider-key test, public publication, DNS change, or AdSense setting was performed.
- Next actions: resolve the FD-unlinked overdue fixture backlog and prove representative ESPN/Football-data ingestion, live freshness, and verified final-score behavior; then complete a real Entra sign-in and distinct author/reviewer/publisher journey. Verify an authorized admin can save and retrieve an encrypted provider credential using the configured arbitrary non-empty master-key text. Complete rights/legal/AdSense/consent owner review, measured performance and crawler checks, a V2 PITR restore, and route separation/rollback rehearsal before Media cutover.
- Media remains not cutover-ready until its existing data-freshness, identity/RBAC, rights, AdSense/legal/consent, performance/crawler, PITR restore and rollback gates are evidenced.

Status: SOURCE IMPLEMENTED; guarded migration, exact-head CI and current-head protected app staging verified. AI master-key configuration is format-agnostic for any non-empty value. Media remains NOT CUTOVER-READY because data freshness/linkage and the operational release gates above remain open.
