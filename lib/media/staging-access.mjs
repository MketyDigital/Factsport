// These exact automation routes each verify their own dedicated bearer token.
// This list is a routing exception only; it does not authorize any request.
const AUTOMATION_PATHS = new Set([
  '/api/internal/live-ingest',
  '/api/internal/community/chat-readiness',
  '/api/internal/editorial-ai/generate',
  '/api/internal/social/claim',
  '/api/internal/social/deliver',
  '/api/internal/social/result',
  '/api/internal/social/events/process',
  '/api/internal/social/events/dispatch',
]);

export function isMediaAutomationPath(pathname) {
  return AUTOMATION_PATHS.has(pathname);
}

// Existing Media-only admin handlers independently decrypt the Entra session,
// check the current DB membership, and require same-origin writes.
export function isMediaAdminApiPath(pathname, method) {
  if (method === 'GET') {
    return pathname === '/api/admin/news' ||
      pathname === '/api/admin/media' ||
      pathname === '/api/admin/media/videos' ||
      pathname === '/api/admin/social/media' ||
      /^\/api\/admin\/media\/[^/]+(?:\/usage)?$/.test(pathname) ||
      /^\/api\/admin\/media\/videos\/[^/]+\/(?:preview|usage)$/.test(pathname) ||
      /^\/api\/admin\/news\/[^/]+\/revisions$/.test(pathname);
  }
  if (method === 'POST') {
    return pathname === '/api/admin/media' ||
      pathname === '/api/admin/media/derivatives' ||
      pathname === '/api/admin/media/videos/direct-upload' ||
      pathname === '/api/admin/media/videos/tus-upload' ||
      /^\/api\/admin\/media\/videos\/[^/]+\/refresh$/.test(pathname) ||
      /^\/api\/admin\/results-review\/[^/]+$/.test(pathname);
  }
  return false;
}


// Reviewed public reads only; private diagnostics, mutations and Prediction remain gated.
const PUBLIC_MEDIA_PAGES = new Set([
  '/', '/about', '/contact', '/advertising-policy', '/editorial-standards',
  '/disclaimer', '/privacy-policy', '/terms', '/matches', '/live', '/highlights',
  '/standings', '/tournaments', '/news', '/search', '/feed.xml', '/robots.txt',
  '/sitemap.xml', '/ads.txt', '/manifest.json', '/logo.png', '/icon.png',
  '/apple-icon.png', '/favicon.ico', '/sw.js',
  '/.well-known/microsoft-identity-association.json',
]);
const PUBLIC_MEDIA_READ_APIS = new Set([
  '/api/matches', '/api/competitions/matches', '/api/settings',
  '/api/cache/match-widget', '/api/cache/standings', '/api/cache/leaders',
  '/api/standings/leaders', '/api/media/live-scores',
  '/api/media/chat/messages', '/api/media/motm', '/api/media/ratings', '/api/media/motm/state', '/api/media/ratings/state',
  '/api/og', '/api/logos/crest',
]);
export function isPublicMediaReadPath(pathname, method) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  return PUBLIC_MEDIA_PAGES.has(pathname) || PUBLIC_MEDIA_READ_APIS.has(pathname) ||
    /^\/(?:news|match|tournaments|embed)\/[^/]+$/.test(pathname) ||
    /^\/api\/match\/[^/]+(?:\/playback)?$/.test(pathname) ||
    /^\/api\/media\/live\/matches\/[^/]+(?:\/stream)?$/.test(pathname) ||
    /^\/api\/media\/videos\/[^/]+\/playback$/.test(pathname) ||
    /^\/api\/media\/(?!live(?:\/|$)|videos(?:\/|$)|chat(?:\/|$)|motm(?:\/|$)|ratings(?:\/|$))[^/]+(?:\/[^/]+)*$/.test(pathname) ||
    /^\/tournaments\/(?:[^/]+\/)*[^/]+\.(?:png|webp|svg|jpe?g|avif)$/.test(pathname);
}
export function isPredictionAccountPath(pathname) {
  return pathname === '/login' || pathname === '/register' || pathname === '/forgot-password' ||
    pathname === '/auth/update-password' || pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') || pathname === '/vip/upgrade';
}

export function isMediaCommunityWritePath(pathname, method) {
  return method === 'POST' && ['/api/media/chat/messages', '/api/media/motm', '/api/media/ratings'].includes(pathname);
}
