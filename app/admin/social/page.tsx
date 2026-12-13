export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { isFactsportSocialReconciliationReady } from '@/lib/adapters/postgres-client';
import { loadAdminSocial, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';
import SocialClient from './SocialClient';
import MatchDeliveryMonitor from './MatchDeliveryMonitor';

export default async function AdminSocialPage() {
  const authorization = await authorizeMediaEditorialAction('social');
  if (!authorization.ok) {
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black">Social publishing access unavailable</h1><p className="mt-2 text-sm">{authorization.error}</p></main>;
  }
  try {
    const data = await loadAdminSocial();
    return <div className="mx-auto max-w-7xl space-y-6 pb-24">
      <header className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Media system / Distribution</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight">Social Publishing</h1>
        <p className="mt-1 text-sm text-slate-500">Prepare and schedule channel-specific social posts independently from match-event automation.</p>
      </header>
      <MatchDeliveryMonitor />
      <SocialClient channels={data.channels as any[]} publications={data.publications as any[]} reconciliations={data.reconciliations as any[]} reconciliationReady={isFactsportSocialReconciliationReady()} />
    </div>;
  } catch (error) {
    const code = adminReadErrorCode(error);
    console.error('V2 social workspace read failed', code);
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black">Social publishing could not load</h1><p className="mt-2 text-sm">The dedicated Media editorial database binding and social channel setup are required. No legacy social configuration or provider credential fallback is used.</p><p className="mt-2 text-xs">Diagnostic: {code}</p></main>;
  }
}
