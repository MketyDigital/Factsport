'use client';

import { useState, useTransition } from 'react';
import { removeAiProviderCredential, saveAiProviderCredential } from './actions';

type Provider = 'mkety-enterprise' | 'mkety-assist';
type CredentialView = {
  provider_id: Provider; api_base_url: string; model_alias: string;
  project_id: string | null; key_last4: string; is_active: boolean; updated_at: string;
};

const defaults: Record<Provider, { origin: string; model: string }> = {
  'mkety-enterprise': { origin: '', model: '' },
  'mkety-assist': { origin: '', model: '' },
};

export default function AiProviderSettingsClient({ initial }: { initial: CredentialView[] }) {
  const active = initial.find(item => item.is_active) || initial[0];
  const [provider, setProvider] = useState<Provider>(active?.provider_id || 'mkety-enterprise');
  const [baseUrl, setBaseUrl] = useState(active?.provider_id === provider ? active.api_base_url : defaults[provider].origin);
  const [model, setModel] = useState(active?.provider_id === provider ? active.model_alias : defaults[provider].model);
  const [projectId, setProjectId] = useState(active?.provider_id === 'mkety-enterprise' ? active.project_id || '' : '');
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'success' | 'error'>('success');
  const [stored, setStored] = useState(initial);
  const [isPending, startTransition] = useTransition();

  function chooseProvider(next: Provider) {
    setProvider(next);
    const saved = stored.find(item => item.provider_id === next);
    setBaseUrl(saved?.api_base_url || defaults[next].origin);
    setModel(saved?.model_alias || defaults[next].model);
    setProjectId(saved?.project_id || '');
    setApiKey('');
    setMessage('');
  }

  function save() {
    setMessage('');
    startTransition(async () => {
      try {
        const result = await saveAiProviderCredential({ provider, apiBaseUrl: baseUrl, modelAlias: model, projectId, apiKey });
        if (!result.success) { setMessageKind('error'); setMessage(result.error); return; }
        setApiKey('');
        setBaseUrl(result.receipt.api_base_url);
        setStored(previous => [result.receipt, ...previous.filter(item => item.provider_id !== result.configuredProvider).map(item => ({...item,is_active:false}))]);
        setMessageKind('success');
        setMessage(`Saved and verified in the database: ${result.configuredProvider}. Key ••••${result.keyLast4}. Provider connectivity has not yet been tested.`);
      } catch {
        setMessageKind('error');
        setMessage('The save response could not be confirmed. Refresh to check the stored receipt before retrying.');
      }
    });
  }

  function remove() {
    startTransition(async () => {
      try {
        const result = await removeAiProviderCredential(provider);
        setMessageKind(result.success?'success':'error');
        setMessage(result.success ? `${provider} credential removed.` : result.error || 'Credential removal failed.');
        if (result.success) { setStored(previous => previous.filter(item=>item.provider_id!==provider)); setApiKey(''); }
      } catch { setMessageKind('error'); setMessage('Removal could not be confirmed. Refresh before retrying.'); }
    });
  }

  const current = stored.find(item => item.provider_id === provider);
  return <section className="mx-auto w-full min-w-0 max-w-3xl space-y-6">
    <header><p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Factsport / Media system</p><h1 className="mt-2 text-3xl font-black tracking-tight">AI provider</h1><p className="mt-2 text-sm text-slate-600">Choose one provider for AI-assisted news, previews, match analysis and roundups. Provider keys are encrypted before database storage and are never returned to this page.</p></header>

    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <label className="block space-y-2 text-xs font-bold text-slate-600">Provider
        <select value={provider} disabled={isPending} onChange={event => chooseProvider(event.target.value as Provider)} className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900">
          <option value="mkety-enterprise">Mkety Enterprise AI API</option>
          <option value="mkety-assist">Mkety Assist workspace API · raw model mode</option>
        </select>
      </label>
      <label className="block space-y-2 text-xs font-bold text-slate-600">Provider HTTPS origin
        <input type="url" required disabled={isPending} value={baseUrl} onChange={event => setBaseUrl(event.target.value)} maxLength={320} placeholder={provider === 'mkety-assist' ? 'https://your-workspace.assist.mkety.app' : 'https://your-enterprise-api.mkety.com'} className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900" />
      </label>
      {provider === 'mkety-assist' && <p className="text-xs text-slate-600">Paste the workspace HTTPS origin or its exact /v1/chat/completions URL. Factsport stores the origin and adds the endpoint automatically.</p>}
      <label className="block space-y-2 text-xs font-bold text-slate-600">Model alias
        <input required value={model} onChange={event => setModel(event.target.value)} maxLength={120} placeholder="Enter the model alias enabled for this API key" className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900" />
      </label>
      {provider === 'mkety-enterprise' && <label className="block space-y-2 text-xs font-bold text-slate-600">Enterprise project ID <span className="font-normal">(optional)</span>
        <input value={projectId} onChange={event => setProjectId(event.target.value)} maxLength={120} className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900" />
      </label>}
      <label className="block space-y-2 text-xs font-bold text-slate-600">API key
        <input type="password" value={apiKey} onChange={event => setApiKey(event.target.value)} autoComplete="new-password" spellCheck={false} maxLength={4096} placeholder={current ? 'Leave blank to keep the saved key; enter a value to rotate it' : 'Paste the provider API key'} className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 p-3 font-mono text-sm text-slate-900" />
      </label>

      {current && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <strong>{current.is_active ? 'Saved in database · Active provider' : 'Saved in database · Inactive provider'}</strong>
        <p className="mt-1 text-xs">{current.model_alias} · key ••••{current.key_last4} · updated {new Date(current.updated_at).toLocaleString()}</p>
        {current.is_active && <p className="mt-1 text-xs">Automatic AI jobs use this provider only. There is no automatic billing/provider fallback.</p>}
      </div>}
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">A saved key only enables the manual Newsroom suggestion currently wired in this build. That output is not independently fact-checked here: an editor must verify every claim against the recorded sources and match data before saving or submitting it. Public publishing remains behind the existing approval flow.</p>
      {message && <p role={messageKind==='error'?'alert':'status'} className={`rounded-xl border p-4 text-sm font-semibold ${messageKind==='error'?'border-red-200 bg-red-50 text-red-900':'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={isPending} onClick={save} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{isPending ? 'Saving…' : current ? 'Save provider settings' : 'Save provider key'}</button>
        {current && <button type="button" disabled={isPending} onClick={remove} className="rounded-lg border border-red-200 px-5 py-3 text-sm font-bold text-red-800 disabled:opacity-50">Remove saved credential</button>}
      </div>
    </div>
  </section>;
}
