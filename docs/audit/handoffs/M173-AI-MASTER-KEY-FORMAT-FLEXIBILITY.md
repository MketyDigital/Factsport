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
- The code changes in this handoff have not yet run exact-head CI or the consolidated app staging deployment.

## Operational boundaries and remaining work

- The value must remain stable across deployments so saved ciphertext can still be decrypted.
- If no value is configured, app deployment proceeds, but admins cannot save encrypted provider credentials.
- Provider API keys remain admin-entered and are not added to GitHub Actions secrets by this change.
- No production deployment, provider-key test, public publication, DNS change, or AdSense setting was performed.
- Next actions: push this source update to `refactor/factsport-v2`; confirm exact-head isolated verification and native build; then dispatch one consolidated `v2-app-staging.yml` run on that exact head and inspect its database probe, routes, authorization, browser/accessibility output, and deployed behavior.
- Media remains not cutover-ready until its existing data-freshness, identity/RBAC, rights, AdSense/legal/consent, performance/crawler, PITR restore and rollback gates are evidenced.

Status: SOURCE IMPLEMENTED; protected migration verified; current-head app staging not yet verified.
