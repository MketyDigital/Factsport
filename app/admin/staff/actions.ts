'use server';

import { revalidatePath } from 'next/cache';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { readMediaEnrollmentProof, createMediaStaffInvite, MEDIA_ACCESS_ROLES } from '@/lib/auth/media-enrollment.mjs';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';

async function verifyCode(code: string) {
  return readMediaEnrollmentProof(code, process.env.FACTSPORT_AUTH_SESSION_SECRET || '', process.env.ENTRA_EXTERNAL_ISSUER || '');
}

export async function createStaffInvitation(email: string, role: string) {
  const access = await authorizeMediaEditorialAction('access_admin');
  if (!access.ok) return { ok: false as const, error: access.error };
  if (typeof email !== 'string' || !MEDIA_ACCESS_ROLES.includes(role)) return { ok:false as const,error:'Choose a valid email and Media role.' };
  try {
    const code = await createMediaStaffInvite({actor:access.user.domainUserId,email,role},
      process.env.FACTSPORT_AUTH_SESSION_SECRET || '',process.env.ENTRA_EXTERNAL_ISSUER || '');
    return {ok:true as const,code};
  } catch {return {ok:false as const,error:'Unable to create invitation. Check the email and role.'};}
}

export async function inspectStaffRequest(code: string) {
  const access = await authorizeMediaEditorialAction('access_admin');
  if (!access.ok) return { ok: false as const, error: access.error };
  try {
    const identity = await verifyCode(code);
    if (!identity.invite || identity.invite.actor !== access.user.domainUserId) throw new Error('administrator_invitation_required');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity.issuer + '\n' + identity.subject));
    const reference = Array.from(new Uint8Array(digest)).slice(0, 8).map(value => value.toString(16).padStart(2, '0')).join('');
    return { ok: true as const, email: identity.email, emailVerified: identity.emailVerified, reference, role:identity.invite.role };
  } catch {
    return { ok: false as const, error: 'Invalid or expired access request. Ask the staff member to sign in again.' };
  }
}

export async function grantStaffAccess(code: string, role: string) {
  const access = await authorizeMediaEditorialAction('access_admin');
  if (!access.ok) return { ok: false as const, error: access.error };
  if (!MEDIA_ACCESS_ROLES.includes(role)) return { ok: false as const, error: 'Choose a permitted Media role.' };
  try {
    const identity = await verifyCode(code);
    if (!identity.invite || identity.invite.actor !== access.user.domainUserId) throw new Error('administrator_invitation_required');
    if (role !== identity.invite.role) throw new Error('invitation_role_mismatch');
    await withFactsportEditorialPostgres(sql => sql`
      SELECT public.media_staff_grant(
        ${access.user.domainUserId}::uuid,${identity.issuer},${identity.subject},
        ${identity.email},${identity.emailVerified},${role},${identity.issuedAt}::bigint
      )
    `);
    revalidatePath('/admin/staff');
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: 'Access could not be granted. Verify the current request and Media access migration.' };
  }
}

export async function revokeStaffAccess(userId: string, role: string, reason: string) {
  const access = await authorizeMediaEditorialAction('access_admin');
  if (!access.ok) return { ok: false as const, error: access.error };
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(userId) ||
      userId === access.user.domainUserId || !MEDIA_ACCESS_ROLES.includes(role) || typeof reason !== 'string' ||
      reason.trim().length < 3 || reason.length > 500) return { ok: false as const, error: 'Select another staff member and enter a reason.' };
  try {
    const rows = await withFactsportEditorialPostgres(sql => sql`
      SELECT public.media_staff_revoke(${access.user.domainUserId}::uuid,${userId}::uuid,${role},${reason.trim()}) AS revoked
    `);
    if (rows[0]?.revoked !== true) return { ok: false as const, error: 'That role is no longer active.' };
    revalidatePath('/admin/staff');
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: 'Role could not be revoked. The last administrator and your own account are protected.' };
  }
}
