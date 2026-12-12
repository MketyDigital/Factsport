export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { loadAdminNewsroom, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';
import Link from 'next/link';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import NewsroomClient from './NewsroomClient';

export default async function AdminNewsPage() {
  const authorization = await authorizeMediaEditorialAction('read');
  if (!authorization.ok) {
    return (
      <main className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-xl font-black text-amber-950">Newsroom access unavailable</h1>
        <p className="mt-2 text-sm text-amber-900">{authorization.error}</p>
      </main>
    );
  }

  try {
    const articles = await loadAdminNewsroom();
    return <NewsroomClient initialArticles={articles as any[]} canRelease={authorization.user.roles.some(role => ['editor','publisher','media_admin'].includes(role))} />;
  } catch (error) {
    const code = adminReadErrorCode(error);
    console.error('V2 newsroom read failed', code);
    return (
      <main className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-xl font-black text-amber-950">Editorial workspace could not load</h1>
        <p className="mt-2 text-sm text-amber-900">
          The editorial query did not complete. Your drafts are not removed by this error. No legacy or public database fallback is used.
        </p>
        <p className="mt-3 text-xs text-amber-900">Diagnostic: {code}</p>
        <Link href="/admin/news" className="mt-4 inline-block rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white">Reload Newsroom</Link>
      </main>
    );
  }
}
