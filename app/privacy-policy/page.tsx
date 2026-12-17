export const runtime = 'edge';
export const metadata = {
  title: 'Privacy Policy | FactSport',
  description: 'How FactSport handles personal information, essential cookies, public editorial content and advertising preferences.',
}

import Link from 'next/link';
import { ChevronLeft, Lock, Eye, Server, Cookie, ShieldCheck } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#F0F2F5] p-6 font-sans text-slate-800">
      <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 rounded-2xl shadow-sm border border-slate-200">
        <Link href="/" className="inline-flex items-center gap-2 text-slate-500 hover:text-blue-600 mb-8 text-sm font-bold transition">
          <ChevronLeft size={16} /> Back to Home
        </Link>
        <header className="mb-10 border-b border-slate-100 pb-6">
          <h1 className="text-3xl font-black uppercase mb-3 flex items-center gap-3 text-slate-900">
            <Lock className="text-blue-600" size={32} /> Privacy Policy
          </h1>
          <p className="text-slate-500 text-sm">Last updated: 16 December 2026</p>
        </header>

        <div className="prose prose-slate prose-sm max-w-none space-y-8">
          <p className="text-lg text-slate-600">
            This policy explains how <strong>FactSport</strong> handles information when visitors use the public football-media website, including news, match information, video embeds and free public features. Separate private products may have their own notices and terms.
          </p>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3 flex items-center gap-2"><Eye size={20} /> 1. Information and purposes</h2>
            <p>For the public Media website, information may include technical details such as browser, device, IP address and request logs, support correspondence, and information voluntarily provided through a public Media feature. The public Media site does not operate Prediction entries, prize campaigns or payment accounts. Any separately operated Prediction product has its own privacy notice and processing purposes.</p>
            <p>We use information to operate and secure the service, provide requested features, prevent abuse, maintain records, respond to requests and meet legal obligations. We do not treat a visit to the public media site as consent to marketing.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3 flex items-center gap-2"><Server size={20} /> 2. Service providers and embedded media</h2>
            <p>FactSport uses infrastructure and service providers for hosting, database operations, identity, security, analytics where configured, and delivery of sports or editorial media. Embedded third-party media, such as YouTube players, may collect information under the provider&apos;s own privacy terms when loaded or used.</p>
            <p>Where a feature sends information to a provider, that processing is subject to the provider&apos;s terms and the applicable configuration of that feature.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3 flex items-center gap-2"><Cookie size={20} /> 3. Cookies, local storage and advertising</h2>
            <p>Essential cookies and storage may be used for security, session continuity, preferences and core site functionality. These are distinct from optional advertising or analytics technologies.</p>
            <p><strong>FactSport does not currently serve Google AdSense advertisements.</strong> If advertising is introduced, the policy and consent experience will be updated before activation. Google and its partners may use cookies, local storage, device identifiers or similar technologies to serve, measure and personalize ads, subject to the user&apos;s choices and applicable law.</p>
            <p>For visitors in the European Economic Area, the United Kingdom and Switzerland, personalized Google advertising requires a Google-certified consent management platform integrated with the IAB Transparency and Consent Framework. Ad technology must not be loaded in a way that bypasses applicable consent requirements. If personalized advertising is introduced, this policy will identify the consent service and relevant partners.</p>
            <p>Users will be able to review or change advertising consent choices through the consent controls provided on the site once advertising is activated. Browser settings may also control cookies, although disabling essential storage can affect site functionality.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3">4. Public display and user-generated information</h2>
            <p>Fan Chat requires an email address to participate, without creating an account. We validate its format but do not verify mailbox ownership. We keep it out of public messages and link each message privately to the supplied email and a pseudonymous visitor identifier for moderation and abuse prevention. Public chat displays a generated fan alias, not your email. Authorized operators may remove abusive messages or restrict participation. Marketing emails are optional and require a separate affirmative choice; declining does not prevent chatting. We record the consent choice and time. A signed browser cookie allows returning participants to chat without re-entering their email for up to 30 days of inactivity, subject to the cookie expiring or being cleared and applicable security checks. You may withdraw marketing consent via the contact channel or unsubscribe instructions in any marketing email.</p>
            <p>Please do not share sensitive personal information in public comments or other public features.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3">5. Retention, security and international processing</h2>
            <p>Information is retained for the period needed to provide the relevant service, protect security, maintain required business records and comply with law. Retention varies by record type. Service providers may process information in countries other than the visitor&apos;s country, subject to applicable safeguards and contractual arrangements.</p>
            <p>We use technical and organizational safeguards appropriate to the service, but no internet transmission or storage system can be guaranteed completely secure.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3">6. Your choices and requests</h2>
            <p>Depending on applicable law, you may have rights to request access, correction, deletion, restriction or portability of personal information, and to object to or withdraw consent for optional processing. Requests must be verified before action. Withdrawal does not affect processing already lawfully carried out.</p>
            <p>Use the official contact channel published by FactSport to submit a privacy request. Do not send passwords, payment credentials or identity documents through public social comments.</p>
          </section>

          <section>
            <h2 className="font-bold text-xl text-slate-900 mb-3 flex items-center gap-2"><ShieldCheck size={20} /> 7. Changes to this policy</h2>
            <p>We may update this policy when the service, providers or legal requirements change. The latest revision date appears at the top of this page. Material changes will be communicated through an appropriate site notice where required.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
