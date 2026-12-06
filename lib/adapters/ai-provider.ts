import 'server-only';

import type { AiProvider, AiProviderId } from '../ports/contracts';
import { MketyAiAdapter } from './mkety-ai';
import { MketyAssistRawModelAdapter } from './mkety-assist-ai';
import { withFactsportEditorialPostgres } from './postgres-client';
import { decryptAiProviderKey } from '../media/ai-credential-crypto';
import { trustedAiProviderOrigin } from '../media/ai-credential-crypto-core.mjs';

export type StoredAiProviderConfig = {
  provider_id: AiProviderId;
  api_base_url: string;
  model_alias: string;
  project_id: string | null;
  api_key_ciphertext: string;
  api_key_iv: string;
  key_version: number;
};

/** Builds a provider from decrypted server-only settings; never chooses a fallback. */
export async function createConfiguredAiProvider(config?: StoredAiProviderConfig): Promise<{ id: AiProviderId; provider: AiProvider }> {
  const selected = config || await withFactsportEditorialPostgres(async sql => {
    const rows = await sql`
      SELECT provider_id, api_base_url, model_alias, project_id,
             api_key_ciphertext, api_key_iv, key_version
      FROM public.media_ai_provider_credentials
      WHERE is_active=true
      LIMIT 1
    `;
    return rows[0] as StoredAiProviderConfig | undefined;
  });
  if (!selected || !['mkety-enterprise', 'mkety-assist'].includes(selected.provider_id)) {
    throw new Error('factsport_ai_provider_not_configured');
  }
  const baseUrl = trustedAiProviderOrigin(selected.api_base_url, selected.provider_id);
  if (!baseUrl) throw new Error('factsport_ai_provider_origin_invalid');
  const apiKey = await decryptAiProviderKey(selected.api_key_ciphertext, selected.api_key_iv, selected.key_version);
  if (selected.provider_id === 'mkety-enterprise') {
    return {
      id: 'mkety-enterprise',
      provider: new MketyAiAdapter({ baseUrl, apiKey, model: selected.model_alias, projectId: selected.project_id || undefined }),
    };
  }
  return {
    id: 'mkety-assist',
    provider: new MketyAssistRawModelAdapter({ baseUrl, apiKey, modelAlias: selected.model_alias }),
  };
}
