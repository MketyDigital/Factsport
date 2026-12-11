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
export async function createMediaEnrollmentProof(identity, secret, expectedIssuer, inviteCode = null) {
  if (!identityValid(identity, expectedIssuer)) throw new Error('invalid_enrollment_identity');
  if (inviteCode) await readMediaStaffInvite(inviteCode,secret,expectedIssuer);
  return new EncryptJWT({ kind: PURPOSE, identityIssuer: identity.issuer, identitySubject: identity.subject,
    email: identity.email, emailVerified: identity.emailVerified, ...(inviteCode ? {inviteCode} : {}) })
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
  const invite = payload.inviteCode ? await readMediaStaffInvite(payload.inviteCode,secret,expectedIssuer) : null;
  if(invite && identity.email?.toLowerCase() !== invite.email) throw new Error('enrollment_email_mismatch');
  return { ...identity, issuedAt: payload.iat, ...(invite ? {invite} : {}) };
}

const INVITE_PURPOSE = 'factsport-media-staff-invite';
function inviteValid(invite, expectedIssuer) {
  return invite && invite.identityIssuer === expectedIssuer &&
    typeof invite.actor === 'string' && /^[0-9a-f-]{36}$/i.test(invite.actor) &&
    typeof invite.email === 'string' && invite.email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email) &&
    MEDIA_ACCESS_ROLES.includes(invite.role) && typeof invite.invitationId === 'string' &&
    /^[0-9a-f-]{36}$/i.test(invite.invitationId) &&
    Number.isInteger(invite.expiresAt) && invite.expiresAt > Math.floor(Date.now()/1000);
}
export async function createMediaStaffInvite({actor,email,role}, secret, expectedIssuer) {
  const invite = {identityIssuer:expectedIssuer,actor,email:String(email).trim().toLowerCase(),role,
    invitationId:crypto.randomUUID(),expiresAt:Math.floor(Date.now()/1000)+24*60*60};
  if(!inviteValid(invite,expectedIssuer)) throw new Error('invalid_media_invite');
  return new EncryptJWT({kind:INVITE_PURPOSE,invite})
    .setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'factsport-media-invite+jwe'})
    .setIssuer(ISSUER).setAudience(INVITE_PURPOSE).setIssuedAt().setExpirationTime(invite.expiresAt)
    .encrypt(key(secret));
}
export async function readMediaStaffInvite(code, secret, expectedIssuer) {
  if(typeof code!=='string'||code.length<80||code.length>2048) throw new Error('invalid_media_invite');
  const {payload,protectedHeader}=await jwtDecrypt(code.trim(),key(secret),{
    issuer:ISSUER,audience:INVITE_PURPOSE,requiredClaims:['iat','exp','iss','aud'],
    keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM'],maxTokenAge:'24h',clockTolerance:5,
  });
  if(protectedHeader.typ!=='factsport-media-invite+jwe'||payload.kind!==INVITE_PURPOSE||
      !inviteValid(payload.invite,expectedIssuer)) throw new Error('invalid_media_invite');
  return payload.invite;
}
