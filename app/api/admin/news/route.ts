export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { loadAdminNewsroom, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';

export async function GET() {
  const headers = {'Cache-Control':'private, no-store', 'Vary':'Cookie', 'X-Content-Type-Options':'nosniff'};
  const access = await authorizeMediaEditorialAction('read');
  if (!access.ok) return NextResponse.json({ok:false,error:access.error},{status:access.status,headers});
  try {
    const articles = await loadAdminNewsroom();
    const canRelease = access.user.roles.some(role=>['editor','publisher','media_admin'].includes(role));
    return NextResponse.json({ok:true,articles,canRelease},{headers});
  } catch (error) {
    const code=adminReadErrorCode(error);
    console.error('V2 newsroom API read failed',code);
    return NextResponse.json({ok:false,error:'Newsroom could not load',code},{status:503,headers});
  }
}
