const BASE64URL_32_BYTE_KEY = /^[A-Za-z0-9_-]{43}$/;
const BASE64_32_BYTE_KEY = /^[A-Za-z0-9+/]{43}=?$/;
const HEX_32_BYTE_KEY = /^[A-Fa-f0-9]{64}$/;

/** Preserve arbitrary non-empty secrets; canonicalize legacy 32-byte key encodings. */
export function normalizeAiCredentialMasterKey(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('ai_credentials_master_key_invalid');
  const input = value.trim();
  let bytes;

  if (BASE64URL_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'base64url');
    if (bytes.byteLength === 32 && bytes.toString('base64url') === input) return bytes.toString('base64url');
  } else if (BASE64_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'base64');
    const standard = bytes.toString('base64');
    if (bytes.byteLength === 32 && (standard === input || standard.replace(/=+$/g, '') === input)) {
      return bytes.toString('base64url');
    }
  } else if (HEX_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'hex');
    if (bytes.byteLength === 32) return bytes.toString('base64url');
  } else {
    return value;
  }

  // Anything outside the legacy encodings is treated as the secret text itself.
  return value;
}
