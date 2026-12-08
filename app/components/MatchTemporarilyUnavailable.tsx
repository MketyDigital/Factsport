import Link from 'next/link';

export default function MatchTemporarilyUnavailable({
  title = 'Match centre temporarily unavailable',
  description = 'Match information could not be loaded right now. Refresh the page to try again.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#F0F2F5] px-4 py-12 text-slate-900">
      <section role="status" aria-labelledby="match-unavailable-title" className="w-full max-w-xl rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm sm:p-9">
        <h1 id="match-unavailable-title" className="text-xl font-black sm:text-2xl">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-600">{description}</p>
        <Link href="/matches" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">
          Browse fixtures and results
        </Link>
      </section>
    </main>
  );
}
