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

test('AI provider keys reject tampering, a different master key, and invalid versions', async () => {
  const sealed = await encryptCredential('enterprise_test_private_credential', keyA);
  await assert.rejects(decryptCredential(sealed.ciphertext, sealed.iv, sealed.keyVersion, keyB), /credential_decryption_failed/);
  const tampered = (sealed.ciphertext[0] === 'A' ? 'B' : 'A') + sealed.ciphertext.slice(1);
  await assert.rejects(decryptCredential(tampered, sealed.iv, sealed.keyVersion, keyA), /credential_decryption_failed/);
  await assert.rejects(decryptCredential(sealed.ciphertext, sealed.iv, 2, keyA), /credential_key_version_unsupported/);
});

test('AI provider key encryption refuses weak master keys and malformed credentials', async () => {
  await assert.rejects(encryptCredential('mka_test_private_credential_123', encodeKey(Buffer.alloc(16))), /credential_encryption_key_must_be_32_bytes/);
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
