import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { auditHandler } from '../ops/factsport-m491-ledger-audit-worker.mjs';

const token = 'a'.repeat(64);
const challenge = 'b'.repeat(64);
const time = 1_800_000_000_000;
const sha = input => createHash('sha256').update(input).digest('hex');
const env = { AUDIT_TOKEN_SHA256: sha(token), AUDIT_EXPIRES_MS: String(time + 60_000),
  PRODUCTION_LEDGER: { connectionString: 'synthetic' } };
const request = (path = '/ledger', credential = token) => new Request(`https://audit.invalid${path}`, {
  method: 'POST', headers: { Authorization: `Bearer ${credential}`, 'X-Factsport-Audit-Challenge': challenge },
});

test('rejects unauthorized or expired requests and never connects during readiness', async () => {
  const handler = auditHandler(() => assert.fail('unexpected database connection'), () => time);
  assert.equal((await handler(request('/ledger', 'c'.repeat(64)), env)).status, 404);
  assert.equal((await handler(request('/ledger'), { ...env, AUDIT_EXPIRES_MS: String(time) })).status, 404);
  assert.equal((await handler(request('/ledger?sql=anything'), env)).status, 404);
  const ready = await handler(request('/ready'), env);
  assert.deepEqual(await ready.json(), { ready: true, databaseConnected: false });
});

test('returns only the fingerprint of a fresh, identity-checked read-only snapshot', async () => {
  const entries = [[0, '0000_example.sql', 'd'.repeat(64)]];
  const handler = auditHandler(async (connection, supplied) => {
    assert.equal(connection, 'synthetic');
    assert.equal(supplied, challenge);
    return { identity_ok: true, read_only: true, observed_at: time, challenge: supplied, entries };
  }, () => time);
  const response = await handler(request(), env);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, readOnly: true, challenge, count: 1,
    ledgerSha256: sha(JSON.stringify(entries)) });
});

test('rejects stale, writable or mismatched ledger observations without exposing rows', async () => {
  for (const changes of [{ observed_at: time - 6000 }, { read_only: false }, { identity_ok: false }, { challenge: token }]) {
    const handler = auditHandler(async () => ({ identity_ok: true, read_only: true, observed_at: time, challenge,
      entries: [[0, 'do-not-emit']], ...changes }), () => time);
    const response = await handler(request(), env);
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { ok: false });
  }
});
