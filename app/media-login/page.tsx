export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { headers, cookies } from 'next/headers';
import { entraCookieNames } from '@/lib/auth/entra-external';
import { readMediaEnrollmentProof } from '@/lib/auth/media-enrollment.mjs';
import { isEntraExternalConfigured, isEntraMediaRequestHost } from '@/lib/auth/entra-external';
import { isFactsportEditorialPostgresReady } from '@/lib/adapters/postgres-client';
import { rejectPrivateProductHost } from '@/app/lib/private-product-host';

export default async function MediaLoginPage({ searchParams }: { searchParams?: { error?: string; access?: string } }) {
  await rejectPrivateProductHost();
  const requestHeaders = await headers();
  const host = (requestHeaders.get('x-forwarded-host') || requestHeaders.get('host') || '').split(',')[0].trim();
  const protocol = (requestHeaders.get('x-forwarded-proto') || 'https').split(',')[0].trim();
  let isConfiguredMediaHost = false;
  try { isConfiguredMediaHost = !!host && isEntraMediaRequestHost(new URL(protocol + '://' + host)); } catch { isConfiguredMediaHost = false; }
  const errorMessages: Record<string, string> = {
    'identity-state-failed': 'The sign-in session expired or did not match. Start again using the same browser tab.',
    'identity-client-credential-failed': 'Microsoft rejected the application credential. The Media operator must check the Entra web app client secret.',
    'identity-token-exchange-failed': 'Microsoft could not exchange the sign-in code. Check the Entra application platform and callback registration.',
    'identity-token-validation-failed': 'The returned identity could not be verified. Contact the Media operator.',
    'identity-account-store-unavailable': 'Your identity was verified, but the Factsport account store is temporarily unavailable.',
    'identity-provider-error': 'Microsoft did not complete sign-in. Try again or contact your administrator.',
    'identity-callback-failed': 'Sign-in could not be completed. Contact the Media administrator.',
  };
  const query = await searchParams;
  const errorMessage = query?.error ? (errorMessages[query.error] || errorMessages['identity-callback-failed']) : null;
  const enrollmentCode = query?.access === 'pending' && isConfiguredMediaHost ? cookies().get(entraCookieNames.enrollment)?.value : undefined;
  const enrollment = enrollmentCode ? await readMediaEnrollmentProof(enrollmentCode, process.env.FACTSPORT_AUTH_SESSION_SECRET || '', process.env.ENTRA_EXTERNAL_ISSUER || '').catch(() => null) : null;
  const entraHostReady = isEntraExternalConfigured() && isConfiguredMediaHost;
  const editorialDatabaseReady = entraHostReady ? await isFactsportEditorialPostgresReady() : false;
  const signInReady = entraHostReady && editorialDatabaseReady;
  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12 text-white">
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white p-8 text-slate-950 shadow-2xl">
      <p className="text-xs font-black uppercase tracking-[.2em] text-blue-700">Factsport Media</p>
      <h1 className="mt-3 text-3xl font-black">Editor sign in</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">Sign in with your authorized Factsport editorial identity. Access is assigned through Factsport Media roles.</p>
      {errorMessage && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{errorMessage}</p>}
      {enrollment && enrollmentCode && <div className="mt-5 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
        <h2 className="font-bold text-blue-950">Identity verified — access approval required</h2>
        <p>{enrollment.email || 'Your Microsoft identity'} has signed in successfully. A Factsport Media administrator must approve this account and assign its role.</p>
        <label htmlFor="enrollment-code" className="block font-semibold">Private access request code (valid 30 minutes)</label>
        <textarea id="enrollment-code" readOnly rows={4} value={enrollmentCode} className="w-full break-all rounded border bg-white p-2 font-mono text-xs"/>
        <p>Share this code privately with your authorized Media administrator. It is not a password or an administrator session. After approval, sign in again.</p>
        <form method="post" action="/api/auth/entra/logout"><button type="submit" className="font-semibold text-blue-800 underline">Clear request and sign out</button></form>
      </div>}
      {query?.access === 'pending' && !enrollment && <p role="alert" className="mt-4 rounded bg-amber-50 p-3 text-sm">Access request expired. Sign in again to generate a fresh request.</p>}
      {signInReady
        ? <a href="/api/auth/entra/start?returnTo=%2Fadmin" className="mt-7 block rounded-xl bg-slate-950 px-5 py-3 text-center text-sm font-bold text-white hover:bg-slate-800">Sign in to Factsport</a>
        : <div role="status" className="mt-7 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            Media sign-in is not provisioned yet. The Entra external tenant/app registration, HTTPS callback, session secret and dedicated editorial database connection must all be configured before sign-in is enabled. No legacy email allowlist fallback is available.
          </div>}
      {signInReady && <details className="mt-5 rounded-xl border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Accept an administrator invitation</summary>
        <p className="mt-2 text-slate-600">Media accounts are invitation-only. Your administrator supplies the private code. There is no public registration.</p>
        <form method="post" action="/api/auth/entra/start" className="mt-3 space-y-2">
          <label htmlFor="invite" className="block font-semibold">Invitation code</label>
          <textarea name="invite" id="invite" required maxLength={2048} rows={3} className="w-full rounded border p-2 text-xs" />
          <button type="submit" className="rounded bg-blue-800 px-3 py-2 font-semibold text-white">Continue with invitation</button>
        </form>
      </details>}
      <p className="mt-4 text-center text-xs text-slate-600">Football fan accounts are created only on <a className="font-semibold underline" href="https://predict.factsport.com/register">Factsport Prediction</a>.</p>
      <Link href="/" className="mt-5 block text-center text-xs font-semibold text-slate-500 hover:text-slate-900">Return to Factsport</Link>
    </section>
  </main>;
}