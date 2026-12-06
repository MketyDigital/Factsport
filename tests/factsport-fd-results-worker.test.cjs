'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const worker = fs.readFileSync('workers/factsport-espn-live-sync.mjs', 'utf8');
const resultPolicy = fs.readFileSync('lib/ingestion/factsport-fd-results.mjs', 'utf8');
const migration = fs.readFileSync('db/migrations/0055_factsport_match_result_verification.sql', 'utf8');
const finalResultMigration = fs.readFileSync('db/migrations/0056_factsport_verified_final_results.sql', 'utf8');
const logicApp = JSON.parse(fs.readFileSync('infra/azure/logic-app-media-sports-sync-staging.json', 'utf8'));
const fdResultsApp = JSON.parse(fs.readFileSync('infra/azure/logic-app-media-fd-results-staging.json', 'utf8'));

test('football-data result endpoint is protected by its dedicated bearer token and restricted writer role', () => {
  const route = worker.indexOf("'/__internal/football-data-result-sync'");
  const tokenGate = worker.indexOf('const expectedTokens = url.pathname ===');
  const dispatch = worker.indexOf("url.pathname === '/__internal/football-data-result-sync'");
  assert.ok(route >= 0 && tokenGate >= 0 && dispatch > tokenGate);
  assert.match(worker, /env\.FACTSPORT_ESPN_RESULT_SYNC_TOKEN/);
  assert.match(worker, /\['\/__internal\/espn-live-sync', '\/__internal\/football-data-result-sync'\]/);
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

test('linked Football-data finals require stable confirmation and can update scores only', () => {
  assert.match(resultPolicy, /Number\(candidate\.observation_count\) < 2/);
  assert.match(worker, /last_observed_at <= now\(\) - interval '4 minutes'/);
  const linkedFinal = worker.slice(worker.indexOf('// Football-data is not allowed to set status'),
    worker.indexOf('// Unlinked fixtures retain the legacy FD result/live fallback'));
  assert.match(linkedFinal, /UPDATE public\.matches SET home_score = \$\{update\.homeScore\}/);
  assert.match(linkedFinal, /away_score = \$\{update\.awayScore\}/);
  assert.doesNotMatch(linkedFinal, /SET status =|match_events =|stats =|points_distributed =/);
  assert.match(linkedFinal, /INSERT INTO public\.match_result_verification_cases/);
  assert.match(finalResultMigration, /football_data_final_result_candidates/);
  assert.match(finalResultMigration, /final_result_provider/);
});

test('ESPN final-score disagreements preserve verified ESPN final provenance without copying scores', () => {
  const start = worker.indexOf("if (decision.action === 'review') {", worker.indexOf('for (const [espnId, match]'));
  const end = worker.indexOf('const changes = decision.action', start);
  const review = worker.slice(start, end);
  assert.match(review, /FINAL\.has\(String\(event\.status/);
  assert.match(review, /FINAL\.has\(String\(summary\.status/);
  assert.match(review, /UPDATE public\.matches SET final_result_provider = 'espn', final_result_verified_at = now\(\)/);
  assert.doesNotMatch(review, /SET[^;`]*home_score\s*=/);
  assert.match(review, /final_result_provider IS DISTINCT FROM 'football-data'/);
});

test('dedicated Logic App calls the result writer every five minutes with protected I/O', () => {
  const definition = fdResultsApp.resources[0].properties.definition;
  assert.equal(definition.triggers.EveryFiveMinutes.recurrence.interval, 5);
  const request = definition.actions.Verify_Football_data_final_results;
  assert.equal(request.inputs.method, 'POST');
  assert.match(request.inputs.uri, /__internal\/football-data-result-sync/);
  assert.equal(request.inputs.headers.Authorization, "@{concat('Bearer ', parameters('footballDataResultToken'))}");
  assert.deepEqual(request.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.equal(logicApp.resources[0].properties.definition.actions.Run_FD_results_due, undefined);
});

test('competition snapshots refresh every half hour and the fast frontend remains three-second ESPN-led', () => {
  const competition = logicApp.resources[0].properties.definition.actions.Competition_snapshots_due;
  assert.match(competition.expression, /'00'/);
  assert.match(competition.expression, /'30'/);
  const fastRoute = fs.readFileSync('app/api/media/live/matches/[id]/route.ts', 'utf8');
  const provider = fs.readFileSync('app/providers/MatchLiveProvider.tsx', 'utf8');
  const badge = fs.readFileSync('app/components/LiveScoreLabel.tsx', 'utf8');
  assert.match(fastRoute, /final_result_provider === 'football-data'/);
  assert.match(fastRoute, /if \(\['LIVE', 'HT'/);
  assert.match(provider, /isLive \? 3000/);
  assert.match(badge, /isLiveNow \? 3000/);
  assert.match(provider, /if \(espnId\) \{/);
  assert.match(badge, /!disablePolling && espnId\) fetchLiveScore\(\)/);
});

test('temporary ESPN preview workflow never deploys or deletes the persistent staging writer', () => {
  const preview = fs.readFileSync('.github/workflows/v2-espn-live-sync-preview.yml', 'utf8');
  assert.match(preview, /factsport-v2-espn-live-preview-\$\{GITHUB_RUN_ID\}/);
  assert.match(preview, /workers\/scripts\/\$\{\{ steps\.deploy\.outputs\.name \}\}/);
  assert.doesNotMatch(preview, /workers\/scripts\/factsport-v2-espn-live-sync"/);
});
