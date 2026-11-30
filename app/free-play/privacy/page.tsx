import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Free Prediction Privacy Notice | FactSport',
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function FreePlayPrivacyPage() {
  return (
    <main className="min-h-screen bg-[#f0f2f5] px-4 py-8 text-slate-900 sm:px-6">
      <article className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <Link href="/free-play" className="text-xs font-bold text-blue-700 hover:underline">← Back to free play</Link>
        <p className="mt-7 text-xs font-black uppercase tracking-[.18em] text-blue-700">FactSport Predict</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Free-play privacy notice</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">This notice describes the information used by the anonymous free-prediction submission flow. It is separate from the public Media privacy notice and registered-account services.</p>
        <div className="prose prose-slate prose-sm mt-8 max-w-none space-y-5">
          <section>
            <h2>Information used</h2>
            <p>Browsing fixtures does not ask for an email. When a new browser participant submits a prediction, the service requests an email address, prediction choice and score, match identifier, and optional display name. A first-party secure, HttpOnly cookie helps recognize that browser; the database stores a one-way hash of its token. The service also processes request/network information to rate-limit abuse.</p>
          </section>
          <section>
            <h2>Why it is used</h2>
            <p>The email is used to record the free-play participant and support prediction history; it is not a login credential or account. Prediction and match details are used to validate, store and score the submitted prediction. Request/network information supports rate limits and service security.</p>
          </section>
          <section>
            <h2>Optional email updates</h2>
            <p>Marketing consent is a separate, optional, unticked choice. Submitting a prediction does not subscribe a participant. An affirmative choice is recorded as pending confirmation; promotional email must not be sent before confirmation.</p>
          </section>
          <section>
            <h2>Storage, retention and choices</h2>
            <p>Prediction records and contact data are stored in the Factsport prediction service. The precise retention schedule, data-controller contact and verified request channel still require publication and owner/legal review before production free-entry activation. Do not treat this notice as a substitute for that release gate.</p>
            <p>Anonymous history depends on the browser cookie. Clearing it or changing devices can prevent the service from recognizing previous free-play activity. This cookie is for service continuity and abuse control, not advertising.</p>
          </section>
          <section>
            <h2>Free-play limits</h2>
            <p>This flow has no entry fee, stake or prize eligibility. It does not use Prediction data to personalize advertising on the Factsport Media site.</p>
          </section>
        </div>
      </article>
    </main>
  );
}
