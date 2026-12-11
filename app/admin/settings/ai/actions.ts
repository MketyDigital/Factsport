'use server';

import { revalidatePath } from 'next/cache';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import { encryptAiProviderKey } from '@/lib/media/ai-credential-crypto';
import { trustedAiProviderOrigin } from '@/lib/media/ai-credential-crypto-core.mjs';

type ProviderId = 'mkety-enterprise' | 'mkety-assist';
type CredentialReceipt = { provider_id: ProviderId; api_base_url: string; model_alias: string; project_id: string | null; key_last4: string; is_active: boolean; updated_at: string };
type Result = { success: true; configuredProvider: ProviderId; keyLast4: string; receipt: CredentialReceipt } | { success: false; error: string };

export async function saveAiProviderCredential(input: {
  provider?: unknown; apiBaseUrl?: unknown; modelAlias?: unknown; projectId?: unknown; apiKey?: unknown;
}): Promise<Result> {
  const authorization = await authorizeMediaEditorialAction('ai_admin');
  if (!authorization.ok) return { success: false, error: authorization.error };

  const provider = input.provider === 'mkety-assist' ? 'mkety-assist' : input.provider === 'mkety-enterprise' ? 'mkety-enterprise' : null;
  const apiBaseUrl = typeof input.apiBaseUrl === 'string' && input.apiBaseUrl.length <= 320
    ? trustedAiProviderOrigin(input.apiBaseUrl.trim(), provider || '') : null;
  const modelAlias = typeof input.modelAlias === 'string' ? input.modelAlias.trim() : '';
  const projectId = typeof input.projectId === 'string' ? input.projectId.trim() : '';
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (!provider) return { success: false, error: 'Choose a supported AI provider.' };
  if (!apiBaseUrl) return { success: false, error: 'Use an approved HTTPS provider origin. For Mkety Assist, the exact /v1/chat/completions endpoint is also accepted. No other paths, query strings or credentials in the URL.' };
  if (!/^[A-Za-z0-9._:/-]{1,120}$/.test(modelAlias)) return { success: false, error: 'Enter a valid model alias.' };
  if (projectId.length > 120 || /[\r\n\0]/.test(projectId)) return { success: false, error: 'Project ID is invalid.' };
  if (apiKey && (apiKey.length < 16 || apiKey.length > 4096 || /[\r\n\0]/.test(apiKey))) {
    return { success: false, error: 'API key format is invalid.' };
  }

  let phase = 'encryption';
  let committed = false;
  try {
    const encrypted = apiKey ? await encryptAiProviderKey(apiKey) : null;
    const keyLast4 = apiKey ? apiKey.slice(-4).replace(/[^\x20-\x7e]/g, '_').padStart(4, '_') : null;
    const actorId = authorization.user.domainUserId;
    phase = 'transaction';
    const saved = await withFactsportEditorialPostgres(sql => sql.begin(async tx => {
      phase = 'existing-credential';
      const existing = await tx`
        SELECT key_last4, api_key_ciphertext, api_key_iv, key_version
        FROM public.media_ai_provider_credentials
        WHERE provider_id=${provider}
        FOR UPDATE
      `;
      if (!encrypted && !existing.length) throw new Error('ai_provider_key_required_for_first_save');
      phase = 'deactivate-previous';
      await tx`UPDATE public.media_ai_provider_credentials SET is_active=false, updated_at=now() WHERE is_active=true`;
      phase = 'credential-upsert';
      const result = await tx`
        INSERT INTO public.media_ai_provider_credentials (
          provider_id, api_base_url, model_alias, project_id,
          api_key_ciphertext, api_key_iv, key_version, key_last4,
          is_active, configured_by, updated_by
        ) VALUES (
          ${provider}, ${apiBaseUrl}, ${modelAlias}, ${projectId || null},
          ${encrypted?.ciphertext ?? existing[0]?.api_key_ciphertext},
          ${encrypted?.iv ?? existing[0]?.api_key_iv},
          ${encrypted?.keyVersion ?? existing[0]?.key_version},
          ${keyLast4 ?? existing[0]?.key_last4}, true,
          ${actorId}::uuid, ${actorId}::uuid
        )
        ON CONFLICT (provider_id) DO UPDATE SET
          api_base_url=EXCLUDED.api_base_url,
          model_alias=EXCLUDED.model_alias,
          project_id=EXCLUDED.project_id,
          api_key_ciphertext=EXCLUDED.api_key_ciphertext,
          api_key_iv=EXCLUDED.api_key_iv,
          key_version=EXCLUDED.key_version,
          key_last4=EXCLUDED.key_last4,
          is_active=true,
          updated_by=EXCLUDED.updated_by,
          updated_at=now()
        RETURNING provider_id, api_base_url, model_alias, project_id, key_last4, is_active, updated_at::text
      `;
      phase = 'audit-insert';
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, details)
        VALUES (
          ${actorId}::uuid, 'ai_provider_configured',
          jsonb_build_object('providerId', ${provider}::text, 'modelAlias', ${modelAlias}::text, 'apiHost', ${new URL(apiBaseUrl).hostname}::text, 'keyRotated', ${Boolean(encrypted)}::boolean)
        )
      `;
      phase = 'commit';
      return result[0] as CredentialReceipt;
    }));
    // The transaction has committed. Re-read only nonsecret metadata from the same
    // database rather than claiming success from submitted form values.
    committed = true;
    phase = 'read-back';
    const rows = await withFactsportEditorialPostgres(sql => sql`
      SELECT provider_id, api_base_url, model_alias, project_id, key_last4, is_active, updated_at::text
      FROM public.media_ai_provider_credentials WHERE provider_id=${provider} AND is_active=true
    `);
    const receipt = rows[0] as CredentialReceipt | undefined;
    if (!receipt || receipt.updated_at !== saved.updated_at || receipt.key_last4 !== saved.key_last4) {
      return { success:false, error:'The save was submitted but the active database receipt could not be confirmed. Refresh before retrying.' };
    }
    // Revalidation is a display concern; a verified database commit must not be reported as failed if it throws.
    try { revalidatePath('/admin/settings/ai'); } catch { console.warn('AI settings cache revalidation unavailable'); }
    return { success: true, configuredProvider: provider, keyLast4: receipt.key_last4.trim(), receipt };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'factsport_ai_credentials_encryption_key_unavailable') {
      return { success: false, error: 'The AI credential vault is not provisioned yet. Provider keys were not saved.' };
    }
    if (code === 'ai_provider_key_required_for_first_save') return { success: false, error: 'Enter the API key for this provider.' };
    const raw = error && typeof error === 'object' && 'code' in error ? String(error.code || '') : '';
    const state = /^[0-9A-Z]{5}$/.test(raw) ? raw : 'none';
    // Never include provider key, query text, bound parameters, exception message, or database details.
    const diagnostic = `AI-SAVE:${phase}:${state}`;
    console.error('AI provider settings diagnostic', diagnostic);
    return { success:false, error: committed
      ? `The transaction committed, but the read-back was not confirmed (${diagnostic}). Refresh before retrying.`
      : `Provider settings could not be saved (${diagnostic}). No successful save was confirmed. Share this diagnostic with your operator, not your API key.` };
  }
}

export async function removeAiProviderCredential(provider: ProviderId): Promise<{ success: boolean; error?: string }> {
  const authorization = await authorizeMediaEditorialAction('ai_admin');
  if (!authorization.ok) return { success: false, error: authorization.error };
  if (!['mkety-enterprise', 'mkety-assist'].includes(provider)) return { success: false, error: 'Unsupported provider.' };
  try {
    await withFactsportEditorialPostgres(sql => sql.begin(async tx => {
      const removed = await tx`
        DELETE FROM public.media_ai_provider_credentials WHERE provider_id=${provider}
        RETURNING provider_id
      `;
      if (!removed.length) return;
      await tx`
        INSERT INTO public.media_editorial_audit_events (actor_user_id, action, details)
        VALUES (${authorization.user.domainUserId}::uuid, 'ai_provider_disabled', jsonb_build_object('providerId', ${provider}::text))
      `;
    }));
    revalidatePath('/admin/settings/ai');
    return { success: true };
  } catch (error) {
    console.error('AI provider credential removal failed');
    return { success: false, error: 'Unable to remove the stored AI provider credential.' };
  }
}
