import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const workflow = JSON.parse(fs.readFileSync(path.join(root, 'infra/azure/logic-app-media-ai-staging-disabled.json'), 'utf8'));
const route = fs.readFileSync(path.join(root, 'app/api/internal/editorial-ai/generate/route.ts'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'db/migrations/0058_factsport_media_ai_generation_runs.sql'), 'utf8');
const cloudShell = fs.readFileSync(path.join(root, 'infra/azure/deploy-media-ai-staging-cloudshell.sh'), 'utf8');

function httpActions(actions) {
  return Object.values(actions).flatMap((action) => {
    if (action.type === 'Http') return [action];
    if (action.type === 'If') return [
      ...httpActions(action.actions || {}),
      ...httpActions(action.else?.actions || {}),
    ];
    return [];
  });
}

test('AI Logic App is disabled by default and HTTP inputs do not retry or log secrets', () => {
  assert.equal(workflow.parameters.enabled.defaultValue, false);
  const actions = httpActions(workflow.resources[0].properties.definition.actions);
  assert.equal(actions.length, 3);
  for (const action of actions) {
    assert.equal(action.inputs.retryPolicy.type, 'none');
    assert.deepEqual(action.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  }
});

test('AI generation only writes private review-required drafts from verified canonical facts', () => {
  assert.match(route, /final_result_verified_at >= now\(\) - interval '24 hours'/);
  assert.match(route, /'draft', 'pending', 'automated'/);
  assert.match(route, /'unpublished-review-required'/);
  assert.doesNotMatch(route, /status\s*=\s*'published'/);
  assert.match(migration, /needs_reconciliation/);
  assert.match(migration, /REVOKE ALL ON public\.media_ai_generation_runs/);
});

test('Cloud Shell deployment helper prompts privately and always deploys the Logic App disabled', () => {
  assert.match(cloudShell, /read -r -s .*FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN/);
  assert.match(cloudShell, /enabled:\{value:false\}/);
  assert.match(cloudShell, /--parameters "@\$PARAMETERS_FILE"/);
  assert.doesNotMatch(cloudShell, /--parameters .*automationToken=\$AUTOMATION_TOKEN/);
});
