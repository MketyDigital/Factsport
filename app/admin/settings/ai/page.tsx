export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { loadAdminAiSettings, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';
import AiProviderSettingsClient from './AiProviderSettingsClient';

export default async function AiProviderSettingsPage() {
  const authorization = await authorizeMediaEditorialAction('ai_admin');
  if (!authorization.ok) return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">AI provider settings unavailable</h1><p className="mt-2 text-sm text-amber-900">{authorization.error}</p></main>;
  try {
    const rows = await loadAdminAiSettings();
    return <AiProviderSettingsClient initial={rows as unknown as Array<{
      provider_id: 'mkety-enterprise' | 'mkety-assist'; api_base_url: string;
      model_alias: string; project_id: string | null; key_last4: string;
      is_active: boolean; updated_at: string;
    }>} />;
  } catch (error) {
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">AI credential settings could not load</h1><p className="mt-2 text-sm text-amber-900">The credential settings query failed. No credentials are displayed or changed. Diagnostic: {adminReadErrorCode(error)}</p></main>;
  }
}
