export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import AiProviderSettingsClient from './AiProviderSettingsClient';

export default async function AiProviderSettingsPage() {
  const authorization = await authorizeMediaEditorialAction('ai_admin');
  if (!authorization.ok) return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">AI provider settings unavailable</h1><p className="mt-2 text-sm text-amber-900">{authorization.error}</p></main>;
  try {
    const rows = await withFactsportEditorialPostgres(sql => sql`
      SELECT provider_id, api_base_url, model_alias, project_id,
             key_last4, is_active, updated_at::text
      FROM public.media_ai_provider_credentials
      ORDER BY is_active DESC, updated_at DESC
    `);
    return <AiProviderSettingsClient initial={rows as unknown as Array<{
      provider_id: 'mkety-enterprise' | 'mkety-assist'; api_base_url: string;
      model_alias: string; project_id: string | null; key_last4: string;
      is_active: boolean; updated_at: string;
    }>} />;
  } catch {
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">AI credential store is not ready</h1><p className="mt-2 text-sm text-amber-900">Apply Media migration 0057 and provision the credential encryption master secret before saving provider keys.</p></main>;
  }
}
