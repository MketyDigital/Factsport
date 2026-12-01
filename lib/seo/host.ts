/** Host checks for public crawl surfaces. Only the canonical Media hostname is indexable. */
export function normalizeHostname(value: string | null | undefined): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const candidate = value.split(',')[0].trim();
  try {
    return new URL(candidate.includes('://') ? candidate : `https://${candidate}`)
      .hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

export function isCanonicalMediaHost(requestHost: string | null | undefined): boolean {
  return normalizeHostname(requestHost) === 'factsport.com';
}

export function isPrivateProductHost(requestHost: string | null | undefined, configuredHost: string | null | undefined): boolean {
  const request = normalizeHostname(requestHost);
  const configured = normalizeHostname(configuredHost);
  return !!request && !!configured && request === configured;
}
