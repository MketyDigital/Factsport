export const runtime='edge';
export const dynamic='force-dynamic';
import { isEntraMediaRequestHost, entraCookieNames } from '@/lib/auth/entra-external';
import { readMediaEnrollmentProof } from '@/lib/auth/media-enrollment.mjs';

const messages:Record<string,string>={
  'identity-state-failed':'Sign-in state or browser cookie did not match. Start a fresh sign-in in the same browser.',
  'identity-client-credential-failed':'Microsoft rejected the web application credential. Check the Entra client secret value and app registration.',
  'identity-token-exchange-failed':'Microsoft rejected the authorization-code exchange. Check the Web callback platform and application credential.',
  'identity-token-validation-failed':'Microsoft returned an identity which could not be verified.',
  'identity-account-store-unavailable':'Microsoft identity verified, but the Factsport account store is temporarily unavailable.',
  'identity-provider-error':'Microsoft did not complete authentication.',
  'identity-invitation-required':'This identity has no Media membership. Ask an existing administrator for an invitation. Public signup is on Prediction only.',
  'identity-invitation-invalid':'Invitation is invalid, expired, issued by a revoked administrator, or does not match the signed-in identity.',
  'identity-callback-failed':'Sign-in could not be completed. Contact the Media operator.',
};
const escape=(value:string)=>value.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
function html(content:string) {
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Factsport Media — Sign-in status</title></head><body style="font-family:system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:1.25rem;line-height:1.6;color:#152238"><p>FACTSPORT MEDIA · ADMINISTRATION</p>'+content+'<p><a href="/media-login">Return to Media sign-in</a></p></body></html>',{
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}
  });
}
export async function GET(request:Request) {
  const url=new URL(request.url);
  if(!isEntraMediaRequestHost(url)) return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  if(url.searchParams.get('access')==='pending') {
    const code=request.headers.get('cookie')?.split(';').map(value=>value.trim()).find(value=>value.startsWith(entraCookieNames.enrollment+'='))?.slice(entraCookieNames.enrollment.length+1);
    const identity=code?await readMediaEnrollmentProof(code,process.env.FACTSPORT_AUTH_SESSION_SECRET||'',process.env.ENTRA_EXTERNAL_ISSUER||'').catch(()=>null):null;
    if(!identity||!code) return html('<h1>Access request unavailable</h1><p>Microsoft sign-in completed but the enrollment cookie was missing, invalid or expired. Start again. Diagnostic: enrollment-cookie-unavailable.</p>');
    return html('<h1>Identity verified — approval required</h1><p>Signed in as '+escape(identity.email||'Microsoft identity')+'. '+(identity.invite?'Your invitation was verified. Send the code to the administrator who invited you.':'First-owner setup: store this code privately in the guarded GitHub owner enrollment secret. No admin account has been created yet.')+'</p><label for="proof">Private enrollment code — valid 30 minutes</label><textarea id="proof" readonly rows="7" style="display:block;width:100%;font:14px monospace;box-sizing:border-box">'+escape(code)+'</textarea><p>After approval, sign in again.</p><form method="post" action="/api/auth/entra/logout"><button type="submit">Clear request and sign out</button></form>');
  }
  const requested=url.searchParams.get('error')||'';
  const code=Object.hasOwn(messages,requested)?requested:'identity-callback-failed';
  return html('<h1>Media sign-in could not complete</h1><p>'+escape(messages[code])+'</p><p>Diagnostic: <code>'+escape(code)+'</code></p>');
}
