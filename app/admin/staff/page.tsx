export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import StaffAccessClient from './StaffAccessClient';

export default async function StaffAccessPage() {
  const access = await authorizeMediaEditorialAction('access_admin');
  if (!access.ok) return <section><h1 className="text-2xl font-black">Staff access unavailable</h1><p>{access.error}</p></section>;
  try {
    const rows = await withFactsportEditorialPostgres(sql => sql`
      SELECT user_id::text,email_hint,email_verified,role_key,granted_at::text
      FROM public.media_staff_roster(${access.user.domainUserId}::uuid)
    `);
    return <StaffAccessClient currentUserId={access.user.domainUserId} roster={rows as unknown as Array<{
      user_id: string; email_hint: string | null; email_verified: boolean; role_key: string; granted_at: string;
    }>} />;
  } catch {
    return <section className="rounded-xl bg-amber-50 p-5"><h1 className="text-xl font-bold">Staff management is not provisioned</h1><p>Apply the reviewed Media access migration before assigning additional roles. Existing administrator sign-in is unaffected.</p></section>;
  }
}
