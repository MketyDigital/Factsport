import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { env } from 'cloudflare:workers'
import { isMediaAutomationPath, isMediaAdminApiPath, isPublicMediaReadPath, isPredictionAccountPath, isMediaCommunityWritePath } from '@/lib/media/staging-access.mjs'

export async function middleware(request: NextRequest) {
  const hostname = request.headers.get('host') || '';
  const isFactsportStagingWorkerHost =
    /^factsport-v2-staging\.[a-z0-9-]+\.workers\.dev(?::\d+)?$/i.test(hostname);

  // The staging hostname itself is a security boundary. If its environment
  // binding is missing or misconfigured, fail closed instead of falling through
  // to the legacy Supabase application paths.
  if (isFactsportStagingWorkerHost && env.FACTSPORT_ENVIRONMENT !== 'staging') {
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // Factsport v2 staging Worker: fail closed by default. The small Entra
  // browser-flow exception below is limited to sign-in endpoints and a session-
  // cookie-present Media admin request; server code still verifies identity/role.
  const pathname = request.nextUrl.pathname;
  const isMediaSignInBrowserPath =
    pathname === '/media-login' ||
    (pathname === '/api/auth/entra/start' && request.method === 'GET') ||
    (pathname === '/api/auth/entra/callback' && request.method === 'GET') ||
    (pathname === '/api/auth/entra/status' && request.method === 'GET') ||
    (pathname === '/api/auth/entra/start' && request.method === 'POST') ||
    (pathname === '/api/auth/entra/logout' && request.method === 'POST');
  const isMediaAdminBrowserPath =
    (pathname === '/admin' || pathname.startsWith('/admin/') || isMediaAdminApiPath(pathname, request.method)) &&
    Boolean(request.cookies.get('__Host-factsport_media_session')?.value);
  // Only exact POST automation routes can reach their dedicated, fail-closed
  // bearer-token handlers without the ephemeral CI staging header.
  const isMediaAutomationRequest = request.method === 'POST' &&
    isMediaAutomationPath(pathname) &&
    (request.headers.get('authorization') || '').startsWith('Bearer ');

  if (env.FACTSPORT_ENVIRONMENT === 'staging' || isFactsportStagingWorkerHost) {
    // Let the real Entra browser flow reach its routes on staging without an
    // out-of-band header. The callback still requires an existing issuer/subject
    // link; admin pages/actions re-decrypt the session and re-check DB membership.
    // Reviewed public Media reads are accessible; all other staging paths remain gated.
    const isCommunityWrite = /^(www\.)?factsport\.com$/i.test(hostname) &&
      env.FACTSPORT_MEDIA_COMMUNITY_BACKEND === 'postgres' && (env.FACTSPORT_MEDIA_COMMUNITY_WRITES === 'enabled' || (pathname === '/api/media/chat/messages' && env.FACTSPORT_MEDIA_CHAT_WRITES === 'enabled')) &&
      isMediaCommunityWritePath(pathname, request.method);
    const isPublicBrowserRead = isPublicMediaReadPath(pathname, request.method);
    const isAdminSignInEntry = (pathname === '/admin' || pathname.startsWith('/admin/')) &&
      (request.method === 'GET' || request.method === 'HEAD');
    const isPredictionAccountRedirect = isPredictionAccountPath(pathname) &&
      (request.method === 'GET' || request.method === 'HEAD');
    if (!isMediaSignInBrowserPath && !isMediaAdminBrowserPath && !isMediaAutomationRequest &&
        !isCommunityWrite && !isPublicBrowserRead && !isAdminSignInEntry && !isPredictionAccountRedirect) {
      const secret = env.FACTSPORT_STAGING_TOKEN;
      const provided = request.headers.get('x-factsport-staging-token') || '';
      if (typeof secret !== 'string' || !secret || !provided ||
          provided.length > 4096 || secret.length > 4096) {
        return new NextResponse('Not found', {
          status: 404,
          headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      const encoder = new TextEncoder();
      const [expectedDigest, providedDigest] = await Promise.all([
        crypto.subtle.digest('SHA-256', encoder.encode(secret)),
        crypto.subtle.digest('SHA-256', encoder.encode(provided)),
      ]);
      const a = new Uint8Array(expectedDigest);
      const b = new Uint8Array(providedDigest);
      let mismatch = 0;
      for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
      if (mismatch !== 0) {
        return new NextResponse('Not found', {
          status: 404,
          headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
        });
      }
    }
  }
  const searchParams = request.nextUrl.search;

  // Health and public match reads are staging-only database probes. The mandatory
  // access-token gate above has already run, so skip legacy Supabase auth.
  if (env.FACTSPORT_ENVIRONMENT === 'staging' && (pathname === '/api/v2/health' || pathname === '/api/v2/staging/db-preflight' || pathname === '/api/matches' || pathname === '/matches')) {
    return NextResponse.next();
  }

  // -----------------------------------------------------------------
  // 🛡️ PART 0: MALICIOUS PAYLOAD & THREAT FILTER
  // -----------------------------------------------------------------
  // Instantly blocks automated bots trying common SQLi or Path Traversal attacks in the URL
  const threatPatterns = /(\%27)|(\')|(\-\-)|(\%23)|(#)|(\%3B)|(;)|(\.\.\/)|(\%2e\%2e\%2f)/i;
  // OAuth authorization codes and state are opaque provider values. The exact Entra callback
  // validates state, PKCE, issuer, audience, signature and nonce in its route handler.
  const isEntraOidcCallback =
    pathname === '/api/auth/entra/callback' && request.method === 'GET';
  if (!isEntraOidcCallback && (threatPatterns.test(pathname) || threatPatterns.test(searchParams))) {
    return new NextResponse('Forbidden Request: Malicious payload detected.', { status: 403 });
  }

  // -----------------------------------------------------------------
  // 🔒 PART 1: ENVIRONMENT LOCK (Staging & Dev)
  // -----------------------------------------------------------------
  // We lock the site ONLY if:
  // 1. It is a Cloudflare Pages dev URL
  // 2. AND it is NOT an API route (Cron Jobs need access to /api)
  const isDevDomain = hostname === 'factsport.pages.dev' || hostname.endsWith('.factsport.pages.dev');
  const isApiRoute = pathname.startsWith('/api');

  if (isDevDomain && !isApiRoute) {
    const basicAuth = request.headers.get('authorization');

    if (basicAuth) {
      const authValue = basicAuth.split(' ')[1];
      // Decodes "username:password"
      const [user, pwd] = atob(authValue).split(':');

      // 👇 CREDENTIALS
      if (user === 'admin' && pwd === '<Do Not Access>') {
        // Password correct? Allow proceed
      } else {
        return new NextResponse('Auth Required.', {
          status: 401,
          headers: { 'WWW-Authenticate': 'Basic realm="Secure Area"' },
        });
      }
    } else {
      return new NextResponse('Auth Required.', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Basic realm="Secure Area"' },
      });
    }
  }

  // -----------------------------------------------------------------
  // PART 2: host-isolated identity middleware
  // -----------------------------------------------------------------
  const rawPrivateProductHost = (process.env.FACTSPORT_PRIVATE_PRODUCT_HOST || '').trim();
  let privateProductHost = '';
  try {
    privateProductHost = rawPrivateProductHost
      ? new URL(rawPrivateProductHost.includes('://') ? rawPrivateProductHost : 'https://' + rawPrivateProductHost).hostname.toLowerCase()
      : '';
  } catch {
    privateProductHost = '';
  }
  const requestHost = request.nextUrl.hostname.toLowerCase();
  const isPrivateProductHost = !!privateProductHost && requestHost === privateProductHost;
  const isMediaAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
  const isMediaAuthPath = pathname === '/media-login' || pathname.startsWith('/api/auth/entra/');

  // Media editorial authentication is Entra-only. Never send Media editors
  // through the legacy Supabase email allowlist or profile-role check.
  if (!isPrivateProductHost) {
    if (isMediaAuthPath) return NextResponse.next();

    // Customer account creation belongs exclusively to the Prediction host.
    if (isPredictionAccountPath(pathname)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new NextResponse('Not found', {status:404, headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}});
      }
      return NextResponse.redirect(new URL(pathname, 'https://predict.factsport.com'), 302);
    }

    if (isMediaAdminPath) {
      const hasEntraMediaSession = Boolean(request.cookies.get('__Host-factsport_media_session')?.value);
      if (!hasEntraMediaSession) {
        return NextResponse.redirect(new URL('/media-login', request.url), 302);
      }
      // Cookie presence is only a routing hint. The admin layout and every
      // protected action decrypt the session and re-check the DB membership.
      return NextResponse.next();
    }

    // Public Media pages do not require a Supabase session refresh on every
    // request. This also keeps Entra callback/login independent of Supabase.
    return NextResponse.next();
  }

  // Only the private Prediction host retains the legacy Supabase session
  // refresh while its separate Entra/account migration remains outstanding.
  // Media admin and Entra endpoints are never served on the Prediction host.
  if (isMediaAutomationPath(pathname) || isMediaAdminApiPath(pathname, request.method)) {
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  if (isMediaAdminPath || isMediaAuthPath) {
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({
            name,
            value,
            ...options,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
          });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '' });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value: '', ...options });
        },
      },
    },
  );

  // This call refreshes only the private Prediction browser session. It does
  // not authorize Media admin or any Prediction business-data operation.
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
