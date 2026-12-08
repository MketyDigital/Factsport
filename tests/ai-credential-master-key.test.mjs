import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAiCredentialMasterKey } from '../lib/media/ai-credential-master-key.mjs';

const rawKey = Buffer.from('factsport-ai-master-key-test-001');
const canonical = rawKey.toString('base64url');

test('normalizes 32-byte AI credential master keys to canonical base64url', () => {
  assert.equal(normalizeAiCredentialMasterKey(canonical), canonical);
  assert.equal(normalizeAiCredentialMasterKey(rawKey.toString('base64')), canonical);
  assert.equal(normalizeAiCredentialMasterKey(rawKey.toString('base64').replace(/=+$/g, '')), canonical);
  assert.equal(normalizeAiCredentialMasterKey(rawKey.toString('hex')), canonical);
  assert.equal(normalizeAiCredentialMasterKey(`  ${rawKey.toString('hex')}\n`), canonical);
});

test('rejects malformed or non-32-byte AI credential master keys without echoing them', () => {
  for (const value of ['', 'not-a-key', Buffer.alloc(16).toString('base64url'), 'g'.repeat(64)]) {
    assert.throws(() => normalizeAiCredentialMasterKey(value), {
      message: 'ai_credentials_master_key_invalid',
    });
  }
  assert.throws(() => normalizeAiCredentialMasterKey(undefined), {
    message: 'ai_credentials_master_key_invalid',
  });
});

test('staging deployment masks and injects only the normalized AI credential master key', () => {
  const workflow = readFileSync('.github/workflows/v2-app-staging.yml', 'utf8');
  assert.match(workflow, /if FACTSPORT_AI_CREDENTIALS_MASTER_KEY_CANONICAL="\$\(node scripts\/media\/normalize-ai-master-key\.mjs 2>\/dev\/null\)"; then/);
  assert.match(workflow, /echo "::add-mask::\$FACTSPORT_AI_CREDENTIALS_MASTER_KEY_CANONICAL"/);
  assert.match(workflow, /--arg key "\$FACTSPORT_AI_CREDENTIALS_MASTER_KEY_CANONICAL"/);
  assert.match(workflow, /::warning::FACTSPORT_AI_CREDENTIALS_MASTER_KEY is malformed/);
});
