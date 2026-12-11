// These exact automation routes each verify their own dedicated bearer token.
// This list is a routing exception only; it does not authorize any request.
const AUTOMATION_PATHS = new Set([
  '/api/internal/live-ingest',
  '/api/internal/editorial-ai/generate',
  '/api/internal/social/claim',
  '/api/internal/social/deliver',
  '/api/internal/social/result',
]);

export function isMediaAutomationPath(pathname) {
  return AUTOMATION_PATHS.has(pathname);
}

// Existing Media-only admin handlers independently decrypt the Entra session,
// check the current DB membership, and require same-origin writes.
export function isMediaAdminApiPath(pathname, method) {
  if (method === 'GET') {
    return pathname === '/api/admin/media' ||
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
