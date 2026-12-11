export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createEntraAuthorization, entraCookieNames, entraCookieOptions, isEntraMediaRequestHost } from '@/lib/auth/entra-external';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  if (!isEntraMediaRequestHost(requestUrl)) return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  try {
    const result = await createEntraAuthorization(requestUrl);
    const response = NextResponse.redirect(result.authorizationUrl, 302);
    response.cookies.set(entraCookieNames.state, result.stateCookie, entraCookieOptions.state);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  } catch (error) {
    console.error('Entra login could not start', error);
    return NextResponse.json({ error: 'Factsport sign-in is not configured or temporarily unavailable.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  if (!isEntraMediaRequestHost(requestUrl)) return new NextResponse('Not found',{status:404});
  if (request.headers.get('origin') !== requestUrl.origin) return new NextResponse('Same-origin invitation required',{status:403});
  try {
    const raw = await request.text();
    if (raw.length > 4096 || !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) throw new Error('invalid_invitation');
    const invite = new URLSearchParams(raw).get('invite')?.trim();
    if (!invite || invite.length > 2048) throw new Error('invalid_invitation');
    const result = await createEntraAuthorization(requestUrl, invite);
    const response = NextResponse.redirect(result.authorizationUrl,303);
    response.cookies.set(entraCookieNames.state,result.stateCookie,entraCookieOptions.state);
    response.headers.set('Cache-Control','no-store');
    response.headers.set('Referrer-Policy','no-referrer');
    return response;
  } catch {
    return NextResponse.redirect(new URL('/api/auth/entra/status?error=identity-invitation-invalid',requestUrl.origin),303);
  }
}
