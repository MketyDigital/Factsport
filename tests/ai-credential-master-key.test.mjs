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

test('staging deploy supplies an ephemeral live-sync secret while Azure polling stays disabled', () => {
  const workflow = readFileSync('.github/workflows/v2-app-staging.yml', 'utf8');
  const cloudflareConfig = readFileSync('cloudflare.config.ts', 'utf8');
  assert.match(workflow, /FACTSPORT_LIVE_SYNC_TOKEN="\$\(openssl rand -hex 32\)"/);
  assert.match(workflow, /echo "::add-mask::\$FACTSPORT_LIVE_SYNC_TOKEN"/);
  assert.match(workflow, /'\. \+ \{FACTSPORT_LIVE_SYNC_TOKEN:\$token\}'/);
  assert.match(workflow, /Azure polling remains disabled/);
  assert.match(cloudflareConfig, /FACTSPORT_LIVE_AZURE_PRIMARY: bindings\.text\(process\.env\.FACTSPORT_LIVE_AZURE_PRIMARY \|\| "false"\)/);
});
