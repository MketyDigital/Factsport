import 'server-only';

import { env as workerEnv } from 'cloudflare:workers';
import type { AiProvider, AiProviderId } from '../ports/contracts';
import { MketyAiAdapter } from './mkety-ai';
import { MketyAssistRawModelAdapter } from './mkety-assist-ai';

type AiEnvironment = Record<string, string | undefined>;

function required(env: AiEnvironment, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`factsport_ai_${key.toLowerCase()}_missing`);
  return value;
}

function trustedHttpsOrigin(value: string, errorCode: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(errorCode); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) {
    throw new Error(errorCode);
  }
  return url.origin;
}

/**
 * Selects one explicitly configured Mkety inference route for this runtime.
 * Enterprise and Assist credentials/billing are separate; never fail over
 * between them when a provider call fails or has an ambiguous outcome.
 */
export function createConfiguredAiProvider(
  env: AiEnvironment = { ...process.env, ...(workerEnv as unknown as AiEnvironment) },
): { id: AiProviderId; provider: AiProvider } {
  const selected = env.AI_PROVIDER?.trim();

  if (selected === 'mkety-enterprise') {
    const baseUrl = trustedHttpsOrigin(required(env, 'MKETY_AI_BASE_URL'), 'factsport_mkety_ai_https_origin_invalid');
    const apiKey = required(env, 'MKETY_AI_API_KEY');
    const model = required(env, 'MKETY_AI_MODEL');
    const projectId = env.MKETY_AI_PROJECT_ID?.trim() || undefined;
    return { id: 'mkety-enterprise', provider: new MketyAiAdapter({ baseUrl, apiKey, model, projectId }) };
  }

  if (selected === 'mkety-assist') {
    const baseUrl = trustedHttpsOrigin(required(env, 'MKETY_ASSIST_BASE_URL'), 'factsport_assist_ai_https_origin_invalid');
    const apiKey = required(env, 'MKETY_ASSIST_API_KEY');
    const modelAlias = required(env, 'MKETY_ASSIST_MODEL');
    return { id: 'mkety-assist', provider: new MketyAssistRawModelAdapter({ baseUrl, apiKey, modelAlias }) };
  }

  throw new Error('factsport_ai_provider_not_configured');
}
