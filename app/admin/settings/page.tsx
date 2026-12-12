export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { loadAdminSettings, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';
import MediaSettingsClient from './MediaSettingsClient';

export default async function MediaSettingsPage() {
  const authorization = await authorizeMediaEditorialAction('publish');
  if (!authorization.ok) return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">Media settings unavailable</h1><p className="mt-2 text-sm text-amber-900">{authorization.error}</p></main>;
  try {
    const rows = await loadAdminSettings();
    const initial = rows[0] as { announcement_text: string | null; announcement_link: string | null; announcement_enabled: boolean } | undefined;
    return <MediaSettingsClient initial={initial ?? null} />;
  } catch (error) {
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black text-amber-950">Media settings could not load</h1><p className="mt-2 text-sm text-amber-900">The dedicated editorial database binding and migration 0025 are required. No legacy settings fallback is allowed.</p><p className="mt-2 text-xs">Diagnostic: {adminReadErrorCode(error)}</p></main>;
  }
}
