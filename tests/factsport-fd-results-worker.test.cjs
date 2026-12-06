'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const worker = fs.readFileSync('workers/factsport-espn-live-sync.mjs', 'utf8');
const migration = fs.readFileSync('db/migrations/0055_factsport_match_result_verification.sql', 'utf8');
const logicApp = JSON.parse(fs.readFileSync('infra/azure/logic-app-media-sports-sync-staging.json', 'utf8'));

test('football-data result endpoint shares the existing bearer gate and restricted live-writer role', () => {
  const route = worker.indexOf("'/__internal/football-data-result-sync'");
  const tokenGate = worker.indexOf('tokenValid(env.FACTSPORT_ESPN_SYNC_TOKEN');
  const dispatch = worker.indexOf("url.pathname === '/__internal/football-data-result-sync'");
  assert.ok(route >= 0 && tokenGate >= 0 && dispatch > tokenGate);
  assert.match(worker, /current_user AS role/);
  assert.match(worker, /identity\.role !== 'factsport_v2_espn_writer'/);
  assert.match(worker, /source = 'football-data' AND points_distributed = false/);
  assert.match(worker, /IS NOT DISTINCT FROM \$\{match\.status\}/);
});

test('football-data final disagreements have durable private review receipts', () => {
  assert.match(worker, /INSERT INTO public\.match_result_verification_cases/);
  assert.match(migration, /final-score-disagreement/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.match_result_verification_cases/);
  assert.match(migration, /REVOKE ALL ON public\.match_result_verification_cases/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON public\.match_result_verification_cases\s+TO factsport_v2_espn_writer/);
  assert.match(migration, /GRANT SELECT ON public\.match_result_verification_cases\s+TO factsport_v2_editorial_writer/);
});

test('Logic Apps calls the result writer every five minutes after the ESPN writer with protected I/O', () => {
  const actions = logicApp.resources[0].properties.definition.actions;
  const due = actions.Run_FD_results_due;
  assert.ok(due);
  assert.match(due.expression, /mod\(int\(formatDateTime\(utcNow\(\),'mm'\)\),5\)/);
  assert.deepEqual(due.runAfter.Run_ESPN_live_sync, ['Succeeded', 'Failed', 'TimedOut', 'Skipped']);
  const request = due.actions.Refresh_FD_live_results;
  assert.equal(request.inputs.method, 'POST');
  assert.match(request.inputs.uri, /__internal\/football-data-result-sync/);
  assert.equal(request.inputs.headers.Authorization, "@{concat('Bearer ', parameters('espnSyncToken'))}");
  assert.deepEqual(request.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
});

test('temporary ESPN preview workflow never deploys or deletes the persistent staging writer', () => {
  const preview = fs.readFileSync('.github/workflows/v2-espn-live-sync-preview.yml', 'utf8');
  assert.match(preview, /factsport-v2-espn-live-preview-\$\{GITHUB_RUN_ID\}/);
  assert.match(preview, /workers\/scripts\/\$\{\{ steps\.deploy\.outputs\.name \}\}/);
  assert.doesNotMatch(preview, /workers\/scripts\/factsport-v2-espn-live-sync"/);
});
