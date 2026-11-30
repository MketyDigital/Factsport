'use client';

import { Check, Copy, Share2 } from 'lucide-react';
import { useState } from 'react';

export default function ShareButton({ title, url, label = 'Share' }: {
  title: string;
  url: string;
  label?: string;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const copyLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      setStatus('copied');
      window.setTimeout(() => setStatus('idle'), 2200);
    } catch {
      setStatus('error');
      window.setTimeout(() => setStatus('idle'), 3200);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `FactSport: ${title}`, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    await copyLink();
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={status === 'copied' ? 'Link copied' : status === 'error' ? 'Unable to copy link' : label}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 active:translate-y-0 motion-reduce:transform-none motion-reduce:transition-none"
    >
      {status === 'copied' ? <Check size={14} aria-hidden="true" /> : status === 'error' ? <Copy size={14} aria-hidden="true" /> : <Share2 size={14} aria-hidden="true" />}
      <span aria-live="polite">
        {status === 'copied' ? 'Link copied' : status === 'error' ? 'Copy unavailable' : label}
      </span>
    </button>
  );
}
