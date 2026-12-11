import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptCredential, encryptCredential, trustedAiProviderOrigin } from '../lib/media/ai-credential-crypto-core.mjs';

const encodeKey = (bytes) => Buffer.from(bytes).toString('base64url');
const keyA = encodeKey(Buffer.from('factsport-ai-master-key-test-001'));
const keyB = encodeKey(Buffer.from('factsport-ai-master-key-test-002'));

test('AI provider keys round-trip with AES-GCM and unique IVs', async () => {
  const first = await encryptCredential('mka_test_private_credential_123', keyA);
  const second = await encryptCredential('mka_test_private_credential_123', keyA);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, 'mka_test_private_credential_123');
  assert.equal(await decryptCredential(first.ciphertext, first.iv, first.keyVersion, keyA), 'mka_test_private_credential_123');
});

test('AI provider encryption preserves legacy base64, base64url and hex master-key bytes', async () => {
  const raw = Buffer.from('factsport-ai-master-key-test-001');
  for (const masterSecret of [raw.toString('base64url'), raw.toString('base64'), raw.toString('hex')]) {
    const sealed = await encryptCredential('mka_test_private_credential_123', masterSecret);
    assert.equal(await decryptCredential(sealed.ciphertext, sealed.iv, sealed.keyVersion, masterSecret), 'mka_test_private_credential_123');
  }
});

test('AI provider keys reject tampering, a different master key, and invalid versions', async () => {
  const sealed = await encryptCredential('enterprise_test_private_credential', keyA);
  await assert.rejects(decryptCredential(sealed.ciphertext, sealed.iv, sealed.keyVersion, keyB), /credential_decryption_failed/);
  const tampered = (sealed.ciphertext[0] === 'A' ? 'B' : 'A') + sealed.ciphertext.slice(1);
  await assert.rejects(decryptCredential(tampered, sealed.iv, sealed.keyVersion, keyA), /credential_decryption_failed/);
  await assert.rejects(decryptCredential(sealed.ciphertext, sealed.iv, 2, keyA), /credential_key_version_unsupported/);
});

test('AI provider key encryption accepts any configured non-empty master-key text', async () => {
  const textKey = 'the existing Factsport AI master key as entered';
  const sealed = await encryptCredential('mka_test_private_credential_123', textKey);
  assert.equal(await decryptCredential(sealed.ciphertext, sealed.iv, sealed.keyVersion, textKey), 'mka_test_private_credential_123');
  await assert.rejects(decryptCredential(sealed.ciphertext, sealed.iv, sealed.keyVersion, 'a different configured key'), /credential_decryption_failed/);
  await assert.rejects(encryptCredential('mka_test_private_credential_123', ''), /credential_master_key_missing/);
});

test('AI provider key encryption rejects malformed provider credentials', async () => {
  await assert.rejects(encryptCredential('short', keyA), /provider_key_invalid/);
  await assert.rejects(encryptCredential('a'.repeat(4097), keyA), /provider_key_invalid/);
});

test('AI provider origins are HTTPS and restricted to the supported Mkety/Factsport hosts', () => {
  assert.equal(trustedAiProviderOrigin('https://api.mkety.com', 'mkety-enterprise'), 'https://api.mkety.com');
  assert.equal(trustedAiProviderOrigin('https://starpips.assist.mkety.app/', 'mkety-assist'), 'https://starpips.assist.mkety.app');
  assert.equal(trustedAiProviderOrigin('https://ai.factsport.com', 'mkety-assist'), 'https://ai.factsport.com');
  assert.equal(trustedAiProviderOrigin('https://attacker.example', 'mkety-enterprise'), null);
  assert.equal(trustedAiProviderOrigin('https://assist.mkety.app/path', 'mkety-assist'), null);
  assert.equal(trustedAiProviderOrigin('http://api.mkety.com', 'mkety-enterprise'), null);
});

test('Assist complete chat endpoint normalizes to origin without weakening host or path checks', () => {
  assert.equal(trustedAiProviderOrigin('https://mkay.assist.mkety.app/v1/chat/completions','mkety-assist'),'https://mkay.assist.mkety.app');
  for(const url of ['https://evil.example/v1/chat/completions','https://mkay.assist.mkety.app/v1/chat/completions?redirect=https://evil.example','https://mkay.assist.mkety.app/v1/chat/completions#x','https://user:pass@mkay.assist.mkety.app/v1/chat/completions','https://mkay.assist.mkety.app:8443/v1/chat/completions','https://mkay.assist.mkety.app/v1/models']) assert.equal(trustedAiProviderOrigin(url,'mkety-assist'),null,url);
  assert.equal(trustedAiProviderOrigin('https://api.mkety.com/v1/chat/completions','mkety-enterprise'),null);
});
