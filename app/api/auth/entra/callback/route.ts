export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { completeEntraCallback, EntraCallbackError, entraCookieNames, entraCookieOptions, isEntraMediaRequestHost } from '@/lib/auth/entra-external';

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isEntraMediaRequestHost(url)) return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const error = url.searchParams.get('error');
  if (error) {
    const response = NextResponse.redirect(new URL('/api/auth/entra/status?error=identity-provider-error', url.origin));
    response.cookies.set(entraCookieNames.state, '', { ...entraCookieOptions.state, maxAge: 0 });
    response.cookies.set(entraCookieNames.enrollment, '', { ...entraCookieOptions.enrollment, maxAge: 0 });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  try {
    const result = await completeEntraCallback({
      requestUrl: url,
      code: url.searchParams.get('code') || '',
      state: url.searchParams.get('state') || '',
      stateCookie: request.headers.get('cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(entraCookieNames.state + '='))?.slice(entraCookieNames.state.length + 1),
    });
    if (result.kind === 'enrollment') {
      const response = NextResponse.redirect(new URL('/api/auth/entra/status?access=pending', url.origin), 303);
      response.cookies.set(entraCookieNames.enrollment, result.enrollmentProof, entraCookieOptions.enrollment);
      response.cookies.set(entraCookieNames.session, '', { ...entraCookieOptions.session, maxAge: 0 });
      response.cookies.set(entraCookieNames.state, '', { ...entraCookieOptions.state, maxAge: 0 });
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Referrer-Policy', 'no-referrer');
      return response;
    }
    const response = NextResponse.redirect(new URL(result.returnTo, url.origin));
    response.cookies.set(entraCookieNames.session, result.session, {
      ...entraCookieOptions.session,
      maxAge: Math.max(0, result.expiresAt - Math.floor(Date.now() / 1000)),
    });
    response.cookies.set(entraCookieNames.state, '', { ...entraCookieOptions.state, maxAge: 0 });
    response.cookies.set(entraCookieNames.enrollment, '', { ...entraCookieOptions.enrollment, maxAge: 0 });
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  } catch (error) {
    const code = error instanceof EntraCallbackError ? error.publicCode : 'identity-callback-failed';
    console.error('Entra callback rejected:', code);
    const response = NextResponse.redirect(new URL('/api/auth/entra/status?error=' + code, url.origin));
    response.cookies.set(entraCookieNames.state, '', { ...entraCookieOptions.state, maxAge: 0 });
    response.cookies.set(entraCookieNames.session, '', { ...entraCookieOptions.session, maxAge: 0 });
    response.cookies.set(entraCookieNames.enrollment, '', { ...entraCookieOptions.enrollment, maxAge: 0 });
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy','no-referrer');
    return response;
  }
}
