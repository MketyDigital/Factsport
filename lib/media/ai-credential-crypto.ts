import 'server-only';

import { env } from 'cloudflare:workers';
import { decryptCredential, encryptCredential } from './ai-credential-crypto-core.mjs';

function encryptionSecret(): string {
  const secret = (env as unknown as Record<string, unknown>).FACTSPORT_AI_CREDENTIALS_MASTER_KEY;
  if (typeof secret !== 'string' || !secret.trim()) throw new Error('factsport_ai_credentials_encryption_key_unavailable');
  return secret.trim();
}

export async function encryptAiProviderKey(plaintext: string): Promise<{
  ciphertext: string; iv: string; keyVersion: number;
}> {
  try {
    return await encryptCredential(plaintext, encryptionSecret());
  } catch (error) {
    if (error instanceof Error && error.message === 'credential_encryption_key_must_be_32_bytes') {
      throw new Error('factsport_ai_credentials_encryption_key_must_be_32_bytes');
    }
    if (error instanceof Error && error.message === 'provider_key_invalid') throw new Error('factsport_ai_provider_key_invalid');
    throw error;
  }
}

export async function decryptAiProviderKey(ciphertext: string, iv: string, keyVersion: number): Promise<string> {
  try {
    return await decryptCredential(ciphertext, iv, keyVersion, encryptionSecret());
  } catch (error) {
    if (error instanceof Error && error.message === 'credential_encryption_key_must_be_32_bytes') {
      throw new Error('factsport_ai_credentials_encryption_key_must_be_32_bytes');
    }
    if (error instanceof Error && error.message === 'credential_key_version_unsupported') {
      throw new Error('factsport_ai_credentials_key_version_unsupported');
    }
    throw new Error('factsport_ai_credentials_decryption_failed');
  }
}
