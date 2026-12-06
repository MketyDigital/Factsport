const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function trustedAiProviderOrigin(value, provider) {
  let url;
  try { url = new URL(value); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const enterpriseHost = host === 'mkety.com' || host.endsWith('.mkety.com') || host === 'mkety.app' || host.endsWith('.mkety.app');
  const assistHost = host === 'assist.mkety.app' || host.endsWith('.assist.mkety.app') || host.endsWith('.factsport.com');
  const providerHost = provider === 'mkety-enterprise' ? enterpriseHost : provider === 'mkety-assist' ? assistHost : false;
  if (!providerHost || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['', '/'].includes(url.pathname) || (url.port && url.port !== '443')) return null;
  return url.origin;
}

function encodeBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

function decodeBase64Url(value) {
  if (typeof value !== 'string' || !value || Array.from(value).some((char) => !B64URL.includes(char))) {
    throw new Error('credential_ciphertext_invalid');
  }
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function asArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function importKey(encodedKey) {
  const raw = decodeBase64Url(encodedKey);
  if (raw.byteLength !== 32) throw new Error('credential_encryption_key_must_be_32_bytes');
  return crypto.subtle.importKey('raw', asArrayBuffer(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptCredential(plaintext, encodedKey) {
  if (typeof plaintext !== 'string' || plaintext.length < 16 || plaintext.length > 4096 || /[\r\n\0]/.test(plaintext)) {
    throw new Error('provider_key_invalid');
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: asArrayBuffer(iv) }, await importKey(encodedKey), encoder.encode(plaintext),
  );
  return { ciphertext: encodeBase64Url(new Uint8Array(encrypted)), iv: encodeBase64Url(iv), keyVersion: 1 };
}

export async function decryptCredential(ciphertext, iv, keyVersion, encodedKey) {
  if (keyVersion !== 1) throw new Error('credential_key_version_unsupported');
  const ivBytes = decodeBase64Url(iv);
  if (ivBytes.byteLength !== 12) throw new Error('credential_iv_invalid');
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: asArrayBuffer(ivBytes) },
      await importKey(encodedKey),
      asArrayBuffer(decodeBase64Url(ciphertext)),
    );
    return decoder.decode(plaintext);
  } catch {
    throw new Error('credential_decryption_failed');
  }
}
