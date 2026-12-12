export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import NewsroomLoader from './NewsroomLoader';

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

  return <NewsroomLoader />;
}
