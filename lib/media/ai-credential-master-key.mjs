const BASE64URL_32_BYTE_KEY = /^[A-Za-z0-9_-]{43}$/;
const BASE64_32_BYTE_KEY = /^[A-Za-z0-9+/]{43}=?$/;
const HEX_32_BYTE_KEY = /^[A-Fa-f0-9]{64}$/;

/** Normalize supported encodings of one random 32-byte AES key to unpadded base64url. */
export function normalizeAiCredentialMasterKey(value) {
  if (typeof value !== 'string') throw new Error('ai_credentials_master_key_invalid');
  const input = value.trim();
  let bytes;

  if (BASE64URL_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'base64url');
    if (bytes.toString('base64url') !== input) throw new Error('ai_credentials_master_key_invalid');
  } else if (BASE64_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'base64');
    const standard = bytes.toString('base64');
    if (standard !== input && standard.replace(/=+$/g, '') !== input) {
      throw new Error('ai_credentials_master_key_invalid');
    }
  } else if (HEX_32_BYTE_KEY.test(input)) {
    bytes = Buffer.from(input, 'hex');
  } else {
    throw new Error('ai_credentials_master_key_invalid');
  }

  if (bytes.byteLength !== 32) throw new Error('ai_credentials_master_key_invalid');
  return bytes.toString('base64url');
}
