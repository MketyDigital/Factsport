const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');

test('provider credentials are restricted to media admins and stored encrypted', () => {
  const auth = read('app/lib/admin/v2-editorial-authorization.ts');
  const action = read('app/admin/settings/ai/actions.ts');
  const migration = read('db/migrations/0057_factsport_media_ai_credentials.sql');
  const page = read('app/admin/settings/ai/page.tsx');
  assert.match(auth, /ai_admin:\s*\['media_admin'\]/);
  assert.match(action, /authorizeMediaEditorialAction\('ai_admin'\)/);
  assert.match(action, /encryptAiProviderKey\(apiKey\)/);
  assert.doesNotMatch(action, /console\.(?:log|error)\([^\n]*apiKey/);
  assert.match(migration, /api_key_ciphertext text NOT NULL/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.media_ai_provider_credentials\s+TO factsport_v2_editorial_writer/);
  assert.doesNotMatch(page, /api_key_ciphertext|api_key_iv/);
});

test('provider runtime decrypts only the active approved endpoint and does not fail over', () => {
  const factory = read('lib/adapters/ai-provider.ts');
  const origin = read('lib/media/ai-credential-crypto-core.mjs');
  const workflow = read('.github/workflows/v2-app-staging.yml');
  assert.match(factory, /WHERE is_active=true/);
  assert.match(factory, /decryptAiProviderKey\(/);
  assert.match(factory, /trustedAiProviderOrigin\(selected\.api_base_url, selected\.provider_id\)/);
  assert.match(origin, /host\.endsWith\('\.mkety\.com'\)/);
  assert.match(origin, /host\.endsWith\('\.assist\.mkety\.app'\)/);
  assert.match(origin, /host\.endsWith\('\.factsport\.com'\)/);
  assert.match(workflow, /FACTSPORT_AI_CREDENTIALS_MASTER_KEY/);
  assert.doesNotMatch(factory, /catch\s*\([^)]*\)\s*\{[^}]*return\s+new\s+Mkety/);
});

test('AI Newsroom output remains a review-only manual suggestion', () => {
  const action = read('app/admin/news/actions.ts');
  const settings = read('app/admin/settings/ai/AiProviderSettingsClient.tsx');
  assert.match(action, /Save an article draft before requesting an AI suggestion/);
  assert.doesNotMatch(action, /Add at least one recorded source/);
  assert.match(action, /const sourceIds = \[source.revision_id, \.\.\.source.sources.map/);
  assert.match(action, /Do not invent citations or sources/);
  assert.match(action, /result\.content/);
  assert.doesNotMatch(action.slice(action.indexOf('export async function generateEditorialAiSuggestion'), action.indexOf('export async function attachExternalVideoToDraft')), /INSERT INTO public\.editorial_articles|UPDATE public\.editorial_articles|publishApprovedEditorial/);
  assert.match(settings, /editor must verify every claim/);
  assert.match(settings, /Public publishing remains behind the existing approval flow/);
});

 test('AI settings save confirmation persists and reflects committed metadata read-back', () => {
  const action=read('app/admin/settings/ai/actions.ts');
  const client=read('app/admin/settings/ai/AiProviderSettingsClient.tsx');
  assert.match(action,/WHERE provider_id=\$\{provider\} AND is_active=true/);
  assert.match(action,/receipt.updated_at !== saved.updated_at/);
  assert.match(client,/Saved and verified in the database/);
  assert.match(client,/Provider connectivity has not yet been tested/);
  assert.doesNotMatch(client,/window\.location\.reload/);
 });

test('Media admin navigation wraps on narrow screens and AI settings show normalized origin',()=>{
  const layout=read('app/admin/layout.tsx');
  const client=read('app/admin/settings/ai/AiProviderSettingsClient.tsx');
  assert.match(layout,/aria-label="Media administration" className="[^"]*min-w-0[^"]*flex-wrap/);
  assert.match(layout,/w-full min-w-0 max-w-7xl flex-wrap/);
  assert.match(client,/setBaseUrl\(result\.receipt\.api_base_url\)/);
});

 test('credential save errors expose safe phase and SQLSTATE but not exception text',()=>{
  const action=read('app/admin/settings/ai/actions.ts');
  assert.match(action,/AI-SAVE:/);
  assert.match(action,/phase = 'credential-upsert'/);
  assert.match(action,/phase = 'audit-insert'/);
  assert.match(action,/committed = true/);
  assert.doesNotMatch(action,/console\.error\([^\n]*, error\)/);
 });

 test('AI credential audit details are constructed as an object by PostgreSQL, not serialized twice',()=>{
  const action=read('app/admin/settings/ai/actions.ts');
  assert.match(action,/jsonb_build_object\('providerId'/);
  assert.doesNotMatch(action,/JSON\.stringify\(\{/);
 });
