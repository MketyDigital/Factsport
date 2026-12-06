# M32 — Entra External ID Media editor identity flow

Date: 2026-11-08
Branch: `refactor/factsport-v2`
Status: OIDC/PKCE and encrypted Media session source committed; isolated verification and native vinext build passed on commit `c8c39f9e3785ace19e93ed37f0da2abba18f5663`; protected staging workflow is running; tenant-specific configuration and real Entra sign-in not yet verified.

## Implemented

- `lib/auth/entra-external.ts` implements configuration-driven OIDC discovery, exact issuer matching, HTTPS endpoint enforcement, authorization code flow, PKCE S256, random state and nonce, encrypted short-lived state cookie, token exchange, RS256/JWKS signature validation, issuer/audience/nonce/expiry validation and encrypted eight-hour Factsport session.
- Login is invite/link-only: callback resolves `(issuer, subject)` against `public.external_identities` using the dedicated editorial PostgreSQL connection. Email is informational only and never links or creates an account.
- `app/api/auth/entra/start/route.ts`, callback and logout routes implement login start, callback and session clearing.
- `app/media-login/page.tsx` is a dedicated Media-host editor entry point and does not use the private Prediction login layout.
- `app/lib/admin/v2-editorial-authorization.ts` now decrypts the Entra Factsport session and rechecks the issuer+subject+internal UUID mapping before querying active Factsport Media memberships for every protected action.
- `middleware.ts` skips the legacy Supabase/email allowlist only when the Entra session cookie is present. This cookie-presence check is not authentication: the admin layout and every protected Media action verify the encrypted session and Factsport role server-side.
- `app/admin/layout.tsx` now uses the Media RBAC workspace capability rather than requiring a Supabase user session.

## Required configuration — values must come from the created Entra external tenant/app registration

- `ENTRA_EXTERNAL_DISCOVERY_URL`: exact HTTPS OIDC discovery URL from the registered external tenant.
- `ENTRA_EXTERNAL_ISSUER`: exact `issuer` value from that discovery document.
- `ENTRA_EXTERNAL_CLIENT_ID`: public browser application client ID.
- `ENTRA_EXTERNAL_REDIRECT_URI`: exact HTTPS callback registered in Entra, matching `/api/auth/entra/callback` on the deployed Media host.
- `FACTSPORT_AUTH_SESSION_SECRET`: cryptographically random 32-byte key encoded as base64url; store as a server-only Cloudflare secret.
- `FACTSPORT_EDITORIAL_HYPERDRIVE`: dedicated writer binding with the minimum SELECT grants required for identity mapping and Media membership checks.

No tenant, app registration, issuer, client ID, callback or secret was created or guessed in this code change. No production credentials or DNS were changed.

## Security and remaining validation

- Validate discovery issuer and HTTPS endpoints; ID token signature is checked against remote JWKS with RS256, exact issuer, client audience, expiry, issued-at and nonce. Multi-audience tokens require matching `azp`.
- State is encrypted and short-lived; verifier is held in the encrypted state cookie; PKCE S256 is mandatory. Return destinations are constrained to same-origin relative paths.
- Factsport internal UUID and Media roles remain authoritative. Unknown external identities are rejected; no email auto-link, implicit user creation or role claim trust.
- Session cookie is `Secure`, `HttpOnly`, `SameSite=Lax`, host-only and eight hours maximum. Logout clears both session and state cookies.
- Need test actual Entra discovery/JWKS/token exchange, wrong issuer/audience/nonce/signature, state replay, PKCE failure, account not linked, revoked membership, session expiry, logout and Media-host routing.
- Need confirm the deployed Media host, configure the Entra app and Cloudflare secrets, and provision editorial Hyperdrive before any live editor sign-in test.
- No social dispatcher, CMS database migration or R2 upload was activated by this identity work.

## CI result update

- Isolated verification: passed, run `42490686096`.
- Native vinext build: passed, run `42490686088`.
- Protected staging: run `42490686122` was in progress at this update; do not call it passed until completion.
- The passing checks include the 163-test engine suite, TypeScript and native Worker build. They do not perform a real Entra tenant login or apply the editorial database migrations.


## 2026-11-18 owner configuration update

The owner reports that the app registration callback URI and required Entra/session secrets have been added to the application configuration. V2 database migrations are now applied, including `external_identities` and `media_editorial_memberships`; [read-only audit 44360257808](https://github.com/MketyDigital/Factsport/actions/runs/44360257808) confirms the broader schema/role state. This does not yet prove a live Entra sign-in. The flow remains invite/link-only: a test editor’s exact issuer+subject must be linked in `external_identities` and have an active Media membership, and the app still needs its dedicated editorial LOGIN/Hyperdrive binding. Complete actual External ID discovery/JWKS/token exchange, linked-user callback, role authorization and logout tests on the Media host before P9A. No workforce tenant login or self-service customer sign-up is implied.


## 2026-11-18 staging binding follow-up

The owner reports the Entra callback URI and required application secrets were added. Dedicated editorial database LOGIN/Hyperdrive provisioning passed in [44362059881](https://github.com/MketyDigital/Factsport/actions/runs/44362059881), and the binding was deployed with the protected staging app in [44362390781](https://github.com/MketyDigital/Factsport/actions/runs/44362390781). This closes the missing runtime binding prerequisite for staging login testing; actual discovery/JWKS/token exchange, approved `(issuer, subject)` link and active Media membership, callback/session, protected editor authorization and logout are still unverified. Never link by email or create a user implicitly.


## 2026-11-18 readiness check fix and staging evidence

The owner screenshot exposed a false-negative readiness check: PostgreSQL `current_user` is the dedicated LOGIN identity `factsport_v2_editorial_app`, not the NOLOGIN capability role `factsport_v2_editorial_writer`. The readiness query now checks the expected login and effective membership in the capability role, plus required read grants. Staging workflow [44367785398](https://github.com/MketyDigital/Factsport/actions/runs/44367785398) passed the actual Media login page “Continue with Microsoft” assertion and Entra start redirect/PKCE check. Interactive account callback/session, approved exact issuer+subject link, active membership, protected editorial actions and logout remain to be accepted in the browser.


## Code-level authorization audit — 2026-12-06

- Reviewed the current Entra start, callback, session, middleware, Media workspace layout and all `app/api/admin/**/*.ts` route handlers on `refactor/factsport-v2`.
- The login flow uses the exact configured HTTPS callback host; encrypted short-lived OIDC state; PKCE S256; nonce; RS256 JWKS verification; exact issuer/audience; and encrypted host-only secure session. Email and token role claims do not grant access. Callback resolves the exact `(issuer, subject)` identity link and rejects unlinked users.
- The workspace layout and each active admin API independently call `authorizeMediaEditorialAction`. Each request decrypts the session, checks the exact external identity link and internal user UUID, then requires a matching non-revoked `media_editorial_memberships` role. Cookie presence only permits routing to the layout; it is not authorization.
- Legacy reset-monthly, run-audit, settings and users APIs are disabled stubs that return the V2 legacy-route-disabled response; they do not retain the old shared-PIN or Supabase-admin behavior. The private Prediction host keeps its separate existing auth boundary.
- This is a source review, not a live-owner acceptance test. The actual owner must complete Entra discovery/JWKS/token exchange in a browser, prove the owner's exact identity link and active Media role, and exercise permitted and denied roles, revocation, logout and expiry on the deployed Media host. No identity was linked or role changed by this audit.


## Owner roster clarification — 2026-12-06

- The owner confirmed that one identity was created for staging testing and the other two approved Media administrators have not been registered yet. The owner authorizes exactly three named email accounts for full Media administrator access; their addresses are intentionally not stored in this public repository.
- The deployed Factsport Media page has a sign-in entry point, not a Factsport-owned administrator registration flow. The observed Microsoft External ID hosted page offers a provider-side “Create one” option; that creates an External ID directory identity only. It does not create a Factsport `app_users` link or grant `media_admin`.
- The callback remains link-only and rejects an identity until its exact `(issuer, subject)` maps to a Factsport user and an active Media membership exists. No email allowlist or email-only auto-link is enabled.
- Remaining task: prepare the owner-controlled onboarding/provisioning path for those three identities, with the two not-yet-created accounts enrolled in the correct External ID tenant and all three explicitly linked and granted `media_admin`. Do not expose open administrator registration or grant any role based only on an email claim. No identities or roles were changed by this clarification.
