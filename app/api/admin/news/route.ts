export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { loadAdminNewsroom, adminReadErrorCode, buildAdminNewsroomPayload } from '@/lib/adapters/postgres-admin-workspace';

export async function GET() {
  const headers = {'Cache-Control':'private, no-store', 'Vary':'Cookie', 'X-Content-Type-Options':'nosniff'};
  const access = await authorizeMediaEditorialAction('read');
  if (!access.ok) return NextResponse.json({ok:false,error:access.error},{status:access.status,headers});
  let phase='article_read';
  try {
    const articles = await loadAdminNewsroom();
    phase='response_build';
    const payload=buildAdminNewsroomPayload(articles,access.user.roles);
    phase='response_encode';
    return NextResponse.json(payload,{headers});
  } catch (error) {
    const code=adminReadErrorCode(error,phase);
    console.error('V2 newsroom API read failed',code);
    return NextResponse.json({ok:false,error:'Newsroom could not load',code},{status:503,headers});
  }
}
