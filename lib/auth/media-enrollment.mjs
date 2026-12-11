import { EncryptJWT, jwtDecrypt } from 'jose';

export const MEDIA_ENROLLMENT_TTL_SECONDS = 30 * 60;
export const MEDIA_ACCESS_ROLES = ['writer', 'editor', 'publisher', 'social_manager', 'media_admin'];
const PURPOSE = 'factsport-media-enrollment';
const ISSUER = 'factsport-media';
function key(secret) {
  const normalized = String(secret || '').replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
  if (bytes.byteLength !== 32) throw new Error('enrollment_key_unavailable');
  return bytes;
}
function identityValid(identity, expectedIssuer) {
  return typeof identity.issuer === 'string' && identity.issuer === expectedIssuer &&
    identity.issuer.startsWith('https://') && typeof identity.subject === 'string' &&
    identity.subject.length > 0 && identity.subject.length <= 512 &&
    (identity.email === null || (typeof identity.email === 'string' && identity.email.length <= 320)) &&
    typeof identity.emailVerified === 'boolean';
}
export async function createMediaEnrollmentProof(identity, secret, expectedIssuer) {
  if (!identityValid(identity, expectedIssuer)) throw new Error('invalid_enrollment_identity');
  return new EncryptJWT({ kind: PURPOSE, identityIssuer: identity.issuer, identitySubject: identity.subject,
    email: identity.email, emailVerified: identity.emailVerified })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM', typ: 'factsport-media-enrollment+jwe' })
    .setIssuer(ISSUER).setAudience(PURPOSE).setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + MEDIA_ENROLLMENT_TTL_SECONDS)
    .encrypt(key(secret));
}
export async function readMediaEnrollmentProof(code, secret, expectedIssuer) {
  if (typeof code !== 'string' || code.length < 80 || code.length > 4096) throw new Error('invalid_enrollment_proof');
  const { payload, protectedHeader } = await jwtDecrypt(code.trim(), key(secret), {
    issuer: ISSUER, audience: PURPOSE, requiredClaims: ['iat', 'exp', 'iss', 'aud'],
    keyManagementAlgorithms: ['dir'], contentEncryptionAlgorithms: ['A256GCM'], maxTokenAge: '30m', clockTolerance: 5,
  });
  const identity = { issuer: payload.identityIssuer, subject: payload.identitySubject, email: payload.email, emailVerified: payload.emailVerified };
  if (protectedHeader.typ !== 'factsport-media-enrollment+jwe' || payload.kind !== PURPOSE ||
      !identityValid(identity, expectedIssuer)) throw new Error('invalid_enrollment_proof');
  return { ...identity, issuedAt: payload.iat };
}
