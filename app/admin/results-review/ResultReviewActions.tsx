'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Props = { id: string; canAcceptProvider: boolean };
type Decision = 'accepted_provider' | 'kept_canonical';

export default function ResultReviewActions({ id, canAcceptProvider }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState<Decision | null>(null);
  const [message, setMessage] = useState('');

  async function resolve(decision: Decision) {
    if (pending) return;
    setPending(decision);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/results-review/${encodeURIComponent(id)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(typeof result.error === 'string' ? result.error : 'The result decision could not be saved.');
        return;
      }
      setMessage('Decision saved.');
      router.refresh();
    } catch {
      setMessage('The result decision could not be saved. Check your connection and reload the review.');
    } finally {
      setPending(null);
    }
  }

  return <div className="mt-4 flex flex-wrap items-center gap-3">
    {canAcceptProvider ? <button type="button" onClick={() => void resolve('accepted_provider')}
      disabled={pending !== null}
      className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60">
      {pending === 'accepted_provider' ? 'Saving…' : 'Accept Football-data score'}
    </button> : null}
    <button type="button" onClick={() => void resolve('kept_canonical')}
      disabled={pending !== null}
      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60">
      {pending === 'kept_canonical' ? 'Saving…' : 'Keep saved result'}
    </button>
    <p role="status" aria-live="polite" className="min-h-5 text-sm text-slate-700">{message}</p>
  </div>;
}
