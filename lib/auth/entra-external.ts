import 'server-only';

import {
  EncryptJWT, createRemoteJWKSet, jwtDecrypt, jwtVerify,
  type JWTPayload,
} from 'jose';

import { createMediaEnrollmentProof, readMediaStaffInvite, MEDIA_ENROLLMENT_TTL_SECONDS } from './media-enrollment.mjs';

const STATE_COOKIE = '__Host-factsport_entra_state';
const ENROLLMENT_COOKIE = '__Host-factsport_media_enrollment';
const SESSION_COOKIE = '__Host-factsport_media_session';
const STATE_TTL_SECONDS = 10 * 60;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

type OidcMetadata = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
};

type EntraState = {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  inviteCode?: string;
};

export type FactsportEntraSession = {
  issuer: string;
  subject: string;
  internalUserId: string;
  email: string | null;
  emailVerified: boolean;
  expiresAt: number;
};

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required identity configuration: ${name}`);
  return value;
}

export function isEntraMediaRequestHost(requestUrl: URL): boolean {
  try {
    const redirectUrl = new URL(required('ENTRA_EXTERNAL_REDIRECT_URI'));
    return redirectUrl.protocol === 'https:' && requestUrl.origin === redirectUrl.origin;
  } catch {
    return false;
  }
}

export function isEntraExternalConfigured(): boolean {
  try {
    const discoveryUrl = new URL(required('ENTRA_EXTERNAL_DISCOVERY_URL'));
    const issuerUrl = new URL(required('ENTRA_EXTERNAL_ISSUER'));
    const redirectUrl = new URL(required('ENTRA_EXTERNAL_REDIRECT_URI'));
    required('ENTRA_EXTERNAL_CLIENT_ID');
    if (discoveryUrl.protocol !== 'https:' || issuerUrl.protocol !== 'https:' ||
        redirectUrl.protocol !== 'https:' || redirectUrl.pathname !== '/api/auth/entra/callback') {
      return false;
    }
    sessionKey();
    return true;
  } catch {
    return false;
  }
}


function sessionKey(): Uint8Array {
  const encoded = required('FACTSPORT_AUTH_SESSION_SECRET');
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
  if (bytes.byteLength !== 32) throw new Error('FACTSPORT_AUTH_SESSION_SECRET must be a base64url-encoded 32-byte key');
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/admin';
  const parsed = new URL(value, 'https://factsport.invalid');
  if (parsed.origin !== 'https://factsport.invalid') return '/admin';
  return parsed.pathname + parsed.search + parsed.hash;
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

async function discovery(): Promise<OidcMetadata> {
  const discoveryUrl = new URL(required('ENTRA_EXTERNAL_DISCOVERY_URL'));
  if (discoveryUrl.protocol !== 'https:') throw new Error('Entra discovery URL must use HTTPS');
  const response = await fetch(discoveryUrl, { cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Entra discovery failed with HTTP ${response.status}`);
  const metadata = await response.json() as OidcMetadata;
  const expectedIssuer = required('ENTRA_EXTERNAL_ISSUER');
  if (metadata.issuer !== expectedIssuer || !metadata.authorization_endpoint ||
      !metadata.token_endpoint || !metadata.jwks_uri) {
    throw new Error('Entra discovery metadata does not match the configured issuer or required endpoints');
  }
  for (const endpoint of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]) {
    if (new URL(endpoint).protocol !== 'https:') throw new Error('Entra OIDC endpoints must use HTTPS');
  }
  return metadata;
}

export async function createEntraAuthorization(requestUrl: URL, inviteCode?: string) {
  const metadata = await discovery();
  const clientId = required('ENTRA_EXTERNAL_CLIENT_ID');
  const redirectUri = required('ENTRA_EXTERNAL_REDIRECT_URI');
  const configuredRedirect = new URL(redirectUri);
  if (configuredRedirect.protocol !== 'https:' || configuredRedirect.href !== new URL('/api/auth/entra/callback', requestUrl.origin).href) {
    throw new Error('Configured Entra callback must exactly match this host callback URL');
  }

  const state = base64url(randomBytes(32));
  const nonce = base64url(randomBytes(32));
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const returnTo = safeReturnTo(requestUrl.searchParams.get('returnTo'));

  if (inviteCode) {
    const invite = await readMediaStaffInvite(inviteCode,required('FACTSPORT_AUTH_SESSION_SECRET'),metadata.issuer);
    if (!await activeInviteAdmin(invite.actor)) throw new Error('inactive_inviting_admin');
  }
  const stateCookie = await new EncryptJWT({ state, nonce, verifier, returnTo, ...(inviteCode ? {inviteCode} : {}) } satisfies EntraState)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(`${STATE_TTL_SECONDS}s`)
    .encrypt(sessionKey());

  const authorization = new URL(metadata.authorization_endpoint);
  authorization.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    response_mode: 'query',
    redirect_uri: redirectUri,
    scope: 'openid profile email',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(inviteCode ? {prompt:'select_account'} : {}),
  }).toString();

  return { authorizationUrl: authorization.toString(), stateCookie };
}

export class EntraCallbackError extends Error {
  constructor(public readonly publicCode: string) { super(publicCode); }
}

export async function completeEntraCallback(input: {
  requestUrl: URL;
  code: string;
  state: string;
  stateCookie: string | undefined;
}) {
  if (!input.stateCookie || !input.code || !input.state) throw new EntraCallbackError('identity-state-failed');
  if (input.code.length > 8192 || input.state.length > 512 || input.stateCookie.length > 16384) {
    throw new EntraCallbackError('identity-state-failed');
  }
  const { payload } = await jwtDecrypt(input.stateCookie, sessionKey(), { clockTolerance: 5 })
    .catch(() => { throw new EntraCallbackError('identity-state-failed'); });
  const stored = payload as JWTPayload & EntraState;
  if (typeof stored.state !== 'string' || stored.state !== input.state ||
      typeof stored.nonce !== 'string' || typeof stored.verifier !== 'string' ||
      typeof stored.returnTo !== 'string') throw new EntraCallbackError('identity-state-failed');

  const metadata = await discovery();
  const clientId = required('ENTRA_EXTERNAL_CLIENT_ID');
  const redirectUri = required('ENTRA_EXTERNAL_REDIRECT_URI');
  const configuredRedirect = new URL(redirectUri);
  if (configuredRedirect.href !== new URL('/api/auth/entra/callback', input.requestUrl.origin).href) {
    throw new Error('OIDC callback host mismatch');
  }

  const tokenResponse = await fetch(metadata.token_endpoint, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      code: input.code,
      redirect_uri: redirectUri,
      code_verifier: stored.verifier,
      ...(process.env.ENTRA_EXTERNAL_CLIENT_SECRET?.trim() ? { client_secret: process.env.ENTRA_EXTERNAL_CLIENT_SECRET.trim() } : {}),
    }),
  });
  if (!tokenResponse.ok) {
    const failure = await tokenResponse.json().catch(() => ({})) as { error?: string; error_codes?: number[] };
    // Only an allowlisted provider code is surfaced; never log tokens, URLs, or provider error descriptions.
    const codes = Array.isArray(failure.error_codes) ? failure.error_codes : [];
    if (codes.includes(7000218) || codes.includes(7000215) || codes.includes(7000222)) {
      throw new EntraCallbackError('identity-client-credential-failed');
    }
    throw new EntraCallbackError('identity-token-exchange-failed');
  }
  const tokens = await tokenResponse.json() as { id_token?: string };
  if (!tokens.id_token) throw new EntraCallbackError('identity-token-validation-failed');

  const jwks = createRemoteJWKSet(new URL(metadata.jwks_uri));
  const verified = await jwtVerify(tokens.id_token, jwks, {
    issuer: metadata.issuer,
    audience: clientId,
    algorithms: ['RS256'],
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat', 'nonce'],
    clockTolerance: 5,
  }).catch(() => { throw new EntraCallbackError('identity-token-validation-failed'); });
  const claims = verified.payload;
  if (claims.nonce !== stored.nonce || typeof claims.sub !== 'string' || !claims.sub) {
    throw new EntraCallbackError('identity-token-validation-failed');
  }
  if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId) {
    throw new EntraCallbackError('identity-token-validation-failed');
  }

  const email = typeof claims.email === 'string' ? claims.email :
    Array.isArray(claims.emails) && typeof claims.emails[0] === 'string' ? claims.emails[0] :
    typeof claims.preferred_username === 'string' ? claims.preferred_username : null;
  const emailVerified = claims.email_verified === true;
  const identity = { issuer: metadata.issuer, subject: claims.sub };
  const internalUserId = await findLinkedFactsportUser(identity.issuer, identity.subject)
    .catch(() => { throw new EntraCallbackError('identity-account-store-unavailable'); });
  if (!internalUserId || stored.inviteCode) {
    if (stored.inviteCode) {
      const invite = await readMediaStaffInvite(stored.inviteCode,required('FACTSPORT_AUTH_SESSION_SECRET'),metadata.issuer)
        .catch(() => { throw new EntraCallbackError('identity-invitation-invalid'); });
      if (email?.trim().toLowerCase() !== invite.email || !await activeInviteAdmin(invite.actor)) {
        throw new EntraCallbackError('identity-invitation-invalid');
      }
    } else if (await mediaAdminHistoryExists().catch(() => { throw new EntraCallbackError('identity-account-store-unavailable'); })) {
      // Once an administrator has existed, unknown identities cannot even
      // request staff enrollment without an invitation from the admin portal.
      throw new EntraCallbackError('identity-invitation-required');
    }
    const enrollmentProof = await createMediaEnrollmentProof({
      ...identity, email: email && email.length <= 320 ? email.trim().toLowerCase() : null, emailVerified,
    }, required('FACTSPORT_AUTH_SESSION_SECRET'), metadata.issuer, stored.inviteCode || null);
    return { kind: 'enrollment' as const, enrollmentProof };
  }

  const expiresAt = Math.min(
    typeof claims.exp === 'number' ? claims.exp : Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  );
  const session = await new EncryptJWT({
    issuer: identity.issuer,
    subject: identity.subject,
    internalUserId,
    email,
    emailVerified,
  })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .encrypt(sessionKey());

  return {
    kind: 'session' as const,
    session,
    expiresAt,
    returnTo: safeReturnTo(stored.returnTo),
  };
}

async function mediaAdminHistoryExists() {
  const { withFactsportEditorialPostgres } = await import('@/lib/adapters/postgres-client');
  const rows = await withFactsportEditorialPostgres(sql => sql`
    SELECT 1 FROM public.media_editorial_memberships WHERE role_key='media_admin' LIMIT 1
  `);
  return rows.length > 0;
}

async function activeInviteAdmin(actor: string) {
  const { withFactsportEditorialPostgres } = await import('@/lib/adapters/postgres-client');
  const rows = await withFactsportEditorialPostgres(sql => sql`
    SELECT 1 FROM public.media_editorial_memberships WHERE user_id=${actor}::uuid AND role_key='media_admin' AND revoked_at IS NULL LIMIT 1
  `);
  return rows.length > 0;
}

async function findLinkedFactsportUser(issuer: string, subject: string): Promise<string | null> {
  const { withFactsportEditorialPostgres } = await import('@/lib/adapters/postgres-client');
  const rows = await withFactsportEditorialPostgres(sql => sql`
    SELECT user_id
    FROM public.external_identities
    WHERE issuer = ${issuer} AND subject = ${subject}
    LIMIT 2
  `);
  if (rows.length !== 1 || typeof rows[0].user_id !== 'string') return null;
  const memberships = await withFactsportEditorialPostgres(sql => sql`
    SELECT 1 FROM public.media_editorial_memberships
    WHERE user_id = ${rows[0].user_id}::uuid AND revoked_at IS NULL LIMIT 1
  `);
  return memberships.length ? rows[0].user_id : null;
}

export async function readFactsportEntraSession(value: string | undefined): Promise<FactsportEntraSession | null> {
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, sessionKey(), { clockTolerance: 5 });
    if (typeof payload.issuer !== 'string' || typeof payload.subject !== 'string' ||
        typeof payload.internalUserId !== 'string' || typeof payload.exp !== 'number') return null;
    return {
      issuer: payload.issuer,
      subject: payload.subject,
      internalUserId: payload.internalUserId,
      email: typeof payload.email === 'string' ? payload.email : null,
      emailVerified: payload.emailVerified === true,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}

export const entraCookieNames = { state: STATE_COOKIE, session: SESSION_COOKIE, enrollment: ENROLLMENT_COOKIE };
export const entraCookieOptions = { state: cookieOptions(STATE_TTL_SECONDS), session: cookieOptions(SESSION_TTL_SECONDS), enrollment: cookieOptions(MEDIA_ENROLLMENT_TTL_SECONDS) };
