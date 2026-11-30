import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Free Prediction Rules | FactSport',
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function FreePlayRulesPage() {
  return (
    <main className="min-h-screen bg-[#f0f2f5] px-4 py-8 text-slate-900 sm:px-6">
      <article className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <Link href="/free-play" className="text-xs font-bold text-blue-700 hover:underline">← Back to free play</Link>
        <p className="mt-7 text-xs font-black uppercase tracking-[.18em] text-blue-700">FactSport Predict</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Free-play rules</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">These rules apply to the anonymous free-prediction flow on this page. They do not describe paid memberships, campaigns, or prize products.</p>
        <ol className="mt-8 list-decimal space-y-5 pl-5 text-sm leading-7 text-slate-700 marker:font-black marker:text-blue-700">
          <li>Browsing fixtures is free and does not require registration or an email address.</li>
          <li>To submit a prediction, select a listed upcoming match, choose the outcome and enter both teams’ predicted scores. The match database decides whether the prediction window is still open.</li>
          <li>Each browser participant may submit one prediction per match. A submitted prediction cannot be changed through this free-play form.</li>
          <li>Email is requested only when a new browser participant submits their first prediction. It identifies the free-play participant and is not a login or account credential. An optional display name may be provided.</li>
          <li>The optional email-updates choice is separate from the prediction and is not required. It starts as pending confirmation; declining it does not affect a prediction.</li>
          <li>This free-play flow requires no payment or stake and does not provide cash prizes or paid-membership eligibility. It is not a sportsbook, betting service, or betting advice.</li>
          <li>Do not submit another person’s email, impersonate another participant, or use automation to evade submission limits. Attempts that fail validation or abuse controls may be blocked.</li>
          <li>Match data can change or be corrected. Predictions are for entertainment and do not guarantee a match result.</li>
        </ol>
        <p className="mt-8 rounded-xl bg-blue-50 p-4 text-xs leading-5 text-blue-950">Prediction history is associated with a secure browser cookie. Clearing browser data or changing browsers may prevent the anonymous history from being recognized.</p>
      </article>
    </main>
  );
}
