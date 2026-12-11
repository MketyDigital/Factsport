const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_32_BYTE_KEY = /^[A-Za-z0-9_-]{43}$/;
const BASE64_32_BYTE_KEY = /^[A-Za-z0-9+/]{43}=?$/;
const HEX_32_BYTE_KEY = /^[A-Fa-f0-9]{64}$/;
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
      (url.port && url.port !== '443')) return null;
  // Assist documents the complete chat endpoint; store only its verified origin.
  // Do not accept arbitrary paths, redirects, query strings, or other hosts.
  if (!['', '/'].includes(url.pathname) &&
      !(provider === 'mkety-assist' && url.pathname === '/v1/chat/completions')) return null;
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

function legacyMasterKeyBytes(masterSecret) {
  if (typeof masterSecret !== 'string' || !masterSecret.trim()) return null;
  const input = masterSecret.trim();

  if (BASE64URL_32_BYTE_KEY.test(input)) {
    try {
      const bytes = decodeBase64Url(input);
      if (bytes.byteLength === 32 && encodeBase64Url(bytes) === input) return bytes;
    } catch {}
  }

  if (BASE64_32_BYTE_KEY.test(input)) {
    try {
      const normalized = input.replace(/=+$/g, '');
      const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      if (bytes.byteLength === 32 && btoa(binary).replace(/=+$/g, '') === normalized) return bytes;
    } catch {}
  }

  if (HEX_32_BYTE_KEY.test(input)) {
    return Uint8Array.from(input.match(/.{2}/g), (pair) => Number.parseInt(pair, 16));
  }

  return null;
}

async function importKey(masterSecret) {
  if (typeof masterSecret !== 'string' || !masterSecret.trim()) throw new Error('credential_master_key_missing');
  // Keep existing ciphertext compatible with the established 32-byte encodings.
  // Other non-empty values become deterministic AES keys from their exact UTF-8 text.
  const raw = legacyMasterKeyBytes(masterSecret) ?? new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(masterSecret)));
  return crypto.subtle.importKey('raw', asArrayBuffer(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptCredential(plaintext, masterSecret) {
  if (typeof plaintext !== 'string' || plaintext.length < 16 || plaintext.length > 4096 || /[\r\n\0]/.test(plaintext)) {
    throw new Error('provider_key_invalid');
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: asArrayBuffer(iv) }, await importKey(masterSecret), encoder.encode(plaintext),
  );
  return { ciphertext: encodeBase64Url(new Uint8Array(encrypted)), iv: encodeBase64Url(iv), keyVersion: 1 };
}

export async function decryptCredential(ciphertext, iv, keyVersion, masterSecret) {
  if (keyVersion !== 1) throw new Error('credential_key_version_unsupported');
  const ivBytes = decodeBase64Url(iv);
  if (ivBytes.byteLength !== 12) throw new Error('credential_iv_invalid');
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: asArrayBuffer(ivBytes) },
      await importKey(masterSecret),
      asArrayBuffer(decodeBase64Url(ciphertext)),
    );
    return decoder.decode(plaintext);
  } catch {
    throw new Error('credential_decryption_failed');
  }
}
