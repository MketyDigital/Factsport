import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { EncryptJWT } from 'jose';
import { readFileSync } from 'node:fs';
import { createMediaEnrollmentProof, readMediaEnrollmentProof, MEDIA_ACCESS_ROLES, createMediaStaffInvite, readMediaStaffInvite } from '../lib/auth/media-enrollment.mjs';

const secret=randomBytes(32).toString('base64url');
const issuer='https://example.invalid/tenant/v2.0';
const identity={issuer,subject:'verified-opaque-subject',email:'staff@example.invalid',emailVerified:false};
test('verified enrollment proof binds exact issuer and subject without using email as authorization', async()=>{
  const code=await createMediaEnrollmentProof(identity,secret,issuer);
  const {issuedAt,...verified}=await readMediaEnrollmentProof(code,secret,issuer);
  assert.deepEqual(verified,identity);
  assert.ok(Number.isInteger(issuedAt));
  assert.ok(!code.includes(identity.email));
  await assert.rejects(readMediaEnrollmentProof(code,secret,'https://other.invalid'));
  await assert.rejects(readMediaEnrollmentProof(code,randomBytes(32).toString('base64url'),issuer));
  const parts=code.split('.'); parts[3]=(parts[3][0]==='a'?'b':'a')+parts[3].slice(1);
  await assert.rejects(readMediaEnrollmentProof(parts.join('.'),secret,issuer));
});
test('session and expired enrollment tokens cannot be used as staff proofs', async()=>{
  const key=Buffer.from(secret,'base64url');
  const session=await new EncryptJWT({issuer,subject:identity.subject,internalUserId:'uuid'}).setProtectedHeader({alg:'dir',enc:'A256GCM'}).setIssuedAt().setExpirationTime('5m').encrypt(key);
  await assert.rejects(readMediaEnrollmentProof(session,secret,issuer));
  const expired=await new EncryptJWT({kind:'factsport-media-enrollment',identityIssuer:issuer,identitySubject:identity.subject,email:identity.email,emailVerified:false}).setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'factsport-media-enrollment+jwe'}).setIssuer('factsport-media').setAudience('factsport-media-enrollment').setIssuedAt(Math.floor(Date.now()/1000)-4000).setExpirationTime(Math.floor(Date.now()/1000)-1).encrypt(key);
  await assert.rejects(readMediaEnrollmentProof(expired,secret,issuer));
  assert.deepEqual(MEDIA_ACCESS_ROLES,['writer','editor','publisher','social_manager','media_admin']);
});
test('unlinked callback creates an enrollment proof, not an admin session; approvals are admin-only and audited',()=>{
  const read=p=>readFileSync(p,'utf8');
  const callback=read('app/api/auth/entra/callback/route.ts');
  const pending=callback.slice(callback.indexOf("if (result.kind === 'enrollment')"),callback.indexOf('const response = NextResponse.redirect(new URL(result.returnTo'));
  assert.match(pending,/entraCookieNames\.enrollment, result\.enrollmentProof/);
  assert.match(pending,/entraCookieNames\.session, '',/);
  assert.doesNotMatch(pending,/result\.session/);
  const actions=read('app/admin/staff/actions.ts');
  assert.equal((actions.match(/authorizeMediaEditorialAction\('access_admin'\)/g)||[]).length,4);
  const migration=read('db/migrations/0061_factsport_media_staff_access.sql');
  assert.match(migration,/SECURITY DEFINER/);
  assert.match(migration,/REVOKE ALL ON FUNCTION/);
  assert.match(migration,/last_media_admin/);
  assert.match(migration,/membership_granted/);
  assert.match(migration,/membership_revoked/);
  const bootstrap=read('workers/factsport-media-owner-bootstrap.mjs');
  assert.match(bootstrap,/history\.count!==0/);
  assert.match(bootstrap,/current_database\(\)/);
  assert.match(bootstrap,/repository_operator_first_owner_bootstrap/);
});

test('staff invitations are distinct from enrollment proof, bound to issuer, email, inviter and role',async()=>{
  const actor='10000000-0000-4000-8000-000000000001';
  const inviteCode=await createMediaStaffInvite({actor,email:identity.email,role:'media_admin'},secret,issuer);
  const invite=await readMediaStaffInvite(inviteCode,secret,issuer);
  assert.equal(invite.actor,actor); assert.equal(invite.role,'media_admin');
  await assert.rejects(readMediaEnrollmentProof(inviteCode,secret,issuer));
  const enrolled=await createMediaEnrollmentProof(identity,secret,issuer,inviteCode);
  assert.deepEqual((await readMediaEnrollmentProof(enrolled,secret,issuer)).invite,invite);
  const wrong=await createMediaEnrollmentProof({...identity,email:'different@example.invalid'},secret,issuer,inviteCode);
  await assert.rejects(readMediaEnrollmentProof(wrong,secret,issuer));
  await assert.rejects(readMediaStaffInvite(inviteCode,secret,'https://wrong.invalid'));
});
