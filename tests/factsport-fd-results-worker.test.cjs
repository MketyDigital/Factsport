'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const worker = fs.readFileSync('workers/factsport-espn-live-sync.mjs', 'utf8');
const resultPolicy = fs.readFileSync('lib/ingestion/factsport-fd-results.mjs', 'utf8');
const migration = fs.readFileSync('db/migrations/0055_factsport_match_result_verification.sql', 'utf8');
const finalResultMigration = fs.readFileSync('db/migrations/0056_factsport_verified_final_results.sql', 'utf8');
const adminResolutionMigration = fs.readFileSync('db/migrations/0060_factsport_admin_gated_result_resolution.sql', 'utf8');
const reviewRoute = fs.readFileSync('app/api/admin/results-review/[id]/route.ts', 'utf8');
const reviewPage = fs.readFileSync('app/admin/results-review/page.tsx', 'utf8');
const reviewActions = fs.readFileSync('app/admin/results-review/ResultReviewActions.tsx', 'utf8');
const logicApp = JSON.parse(fs.readFileSync('infra/azure/logic-app-media-sports-sync-staging.json', 'utf8'));

test('football-data result endpoint is protected by its dedicated bearer token and restricted writer role', () => {
  const route = worker.indexOf("'/__internal/football-data-result-sync'");
  const tokenGate = worker.indexOf('const expectedTokens = url.pathname ===');
  const dispatch = worker.indexOf("url.pathname === '/__internal/football-data-result-sync'");
  assert.ok(route >= 0 && tokenGate >= 0 && dispatch > tokenGate);
  assert.match(worker, /env\.FACTSPORT_ESPN_RESULT_SYNC_TOKEN/);
  assert.match(worker, /\['\/__internal\/espn-live-sync', '\/__internal\/football-data-result-sync'\]/);
  assert.match(worker, /\? \[env\.FACTSPORT_ESPN_RESULT_SYNC_TOKEN\]/);
  assert.doesNotMatch(worker, /\[env\.FACTSPORT_ESPN_RESULT_SYNC_TOKEN, env\.FACTSPORT_ESPN_SYNC_TOKEN\]/);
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

test('linked Football-data finals require stable confirmation and remain unchanged until admin review', () => {
  assert.match(resultPolicy, /Number\(candidate\.observation_count\) < 2/);
  assert.match(worker, /last_observed_at <= now\(\) - interval '4 minutes'/);
  const linkedFinal = worker.slice(worker.indexOf('// ESPN remains authoritative on linked matches'),
    worker.indexOf('// Unlinked fixtures retain the legacy FD result/live fallback'));
  assert.doesNotMatch(linkedFinal, /UPDATE public\.matches/);
  assert.match(linkedFinal, /INSERT INTO public\.match_result_verification_cases/);
  assert.match(linkedFinal, /resolution_status IN \('accepted_provider', 'kept_canonical', 'dismissed'\)/);
  assert.match(finalResultMigration, /football_data_final_result_candidates/);
  assert.match(finalResultMigration, /final_result_provider/);
});

test('Football-data history sync is bounded to supported competitions and rejects a truncated page', () => {
  assert.match(resultPolicy, /FOOTBALL_DATA_RESULT_LOOKBACK_DAYS = 45/);
  assert.match(worker, /footballDataResultWindow\(now, body\.dryRun !== false\)/);
  assert.match(worker, /FOOTBALL_DATA_RESULT_LIMIT = 500/);
  assert.match(worker, /url\.searchParams\.set\('competitions', \[\.\.\.RESULT_COMPETITIONS\]\.join\(','\)\)/);
  assert.doesNotMatch(worker.slice(worker.indexOf('async function handleFootballDataResultSync')), /url\.searchParams\.set\('limit'/);
  assert.match(worker, /providerPayload\.matches\.length === FOOTBALL_DATA_RESULT_LIMIT/);
  assert.match(worker, /providerPayload\.resultSet\.count > providerPayload\.matches\.length/);
});

test('result review is media-admin-only, same-origin, stable-confirmed, and settled-safe', () => {
  assert.match(reviewRoute, /authorizeMediaEditorialAction\('results_admin'\)/);
  assert.match(reviewRoute, /isSameOriginRequest\(request\)/);
  assert.match(reviewRoute, /FOR UPDATE OF c, m/);
  assert.doesNotMatch(reviewRoute, /FOR SHARE/);
  assert.match(reviewRoute, /observation_count\) >= 2/);
  assert.match(reviewRoute, /4 \* 60_000/);
  assert.match(reviewRoute, /points_distributed = false/);
  assert.match(reviewRoute, /source_updated_at = now\(\), updated_at = now\(\), version = version \+ 1/);
  assert.match(reviewPage, /Proposed Football-data score/);
  assert.doesNotMatch(reviewPage, /Enforced Football-data full-time score/);
  assert.match(reviewPage, /LIMIT \$\{PAGE_SIZE \+ 1\}/);
  assert.match(reviewPage, /aria-label="Result review pages"/);
  assert.match(reviewPage, /Older reviews/);
  assert.match(reviewActions, /Accept Football-data score/);
  assert.match(reviewActions, /Keep saved result/);
  assert.match(reviewActions, /focus-visible:ring-2/);
  assert.match(adminResolutionMigration, /ADD COLUMN IF NOT EXISTS resolved_by uuid/);
  assert.match(adminResolutionMigration, /GRANT SELECT ON public\.football_data_final_result_candidates TO factsport_v2_editorial_writer/);
  assert.doesNotMatch(adminResolutionMigration, /GRANT UPDATE(?:\s*\([^)]*\))?\s+ON public\.football_data_final_result_candidates/);
  assert.match(adminResolutionMigration, /home_score, away_score, final_result_provider, final_result_verified_at,[\s\S]*source_updated_at, updated_at, version/);
});

test('ESPN final-score disagreements preserve verified ESPN final provenance without copying scores', () => {
  const start = worker.indexOf("if (decision.action === 'review') {", worker.indexOf('for (const [espnId, match]'));
  const end = worker.indexOf('const changes = decision.action', start);
  const review = worker.slice(start, end);
  assert.match(review, /FINAL\.has\(String\(event\.status/);
  assert.match(review, /FINAL\.has\(String\(summary\.status/);
  assert.match(review, /UPDATE public\.matches SET final_result_provider = 'espn', final_result_verified_at = now\(\)/);
  const updateSet=review.slice(review.indexOf('UPDATE public.matches SET'),review.indexOf('WHERE id ='));
  assert.doesNotMatch(updateSet, /home_score\s*=/);
  assert.match(review, /final_result_provider IS DISTINCT FROM 'football-data'/);
  assert.match(review, /summary.home_score === match.home_score && summary.away_score === match.away_score/);
  assert.match(review, /home_score = \$\{summary.home_score\} AND away_score = \$\{summary.away_score\}/);
});

test('the single sports Logic App calls the result writer every five minutes after ESPN with protected I/O', () => {
  const definition = logicApp.resources[0].properties.definition;
  assert.equal(definition.triggers.EveryMinute.recurrence.interval, 1);
  const due = definition.actions.Run_FD_results_due;
  assert.deepEqual(due.runAfter, { Run_ESPN_live_sync: ['Succeeded'] });
  assert.match(due.expression, /'00'.*'05'.*'55'/);
  const request = due.actions.Verify_Football_data_final_results;
  assert.equal(request.inputs.method, 'POST');
  assert.match(request.inputs.uri, /__internal\/football-data-result-sync/);
  assert.equal(request.inputs.headers.Authorization, "@{concat('Bearer ', parameters('footballDataResultToken'))}");
  assert.deepEqual(request.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.deepEqual(request.inputs.retryPolicy, { type: 'none' });
  assert.deepEqual(due.actions.Wait_between_FD_result_and_schedule.runAfter,
    { Verify_Football_data_final_results: ['Succeeded', 'Failed', 'TimedOut'] });
  assert.equal(logicApp.parameters.footballDataResultToken.type, 'secureString');
  assert.equal(definition.parameters.footballDataResultToken.type, 'SecureString');
});

test('competition snapshots refresh every half hour and live ESPN polling is shared server-side every three seconds', () => {
  const competition = logicApp.resources[0].properties.definition.actions.Competition_snapshots_due;
  assert.match(competition.expression, /'00'/);
  assert.match(competition.expression, /'30'/);
  const fastRoute = fs.readFileSync('app/api/media/live/matches/[id]/route.ts', 'utf8');
  const streamRoute = fs.readFileSync('app/api/media/live/matches/[id]/stream/route.ts', 'utf8');
  const fanout = fs.readFileSync('workers/factsport-live-match-fanout.mjs', 'utf8');
  const provider = fs.readFileSync('app/providers/MatchLiveProvider.tsx', 'utf8');
  const badge = fs.readFileSync('app/components/LiveScoreLabel.tsx', 'utf8');
  assert.match(fastRoute, /final_result_provider === 'football-data'/);
  assert.match(fastRoute, /if \(isLiveMatchStatus\(status\)\) return 3/);
  assert.match(streamRoute, /getRoomMatch\(request, params\.id\)/);
  assert.match(fanout, /const POLL_INTERVAL_MS = 3_000/);
  assert.match(provider, /pollInterval = finalResultVerified \|\| finalResultCheckWindowComplete \? null : \(isFinished \? 300000 : isLive \? 30000 : 60000\)/);
  assert.match(badge, /pollInterval = isLiveNow \|\| finalResultVerified \? null/);
  assert.match(provider, /if \(espnId\) \{/);
  assert.match(badge, /!disablePolling && espnId && !isLiveMatchStatus\(currentDataStatus\)\) fetchLiveScore\(\)/);
});

test('temporary ESPN preview workflow never deploys or deletes the persistent staging writer', () => {
  const preview = fs.readFileSync('.github/workflows/v2-espn-live-sync-preview.yml', 'utf8');
  assert.match(preview, /factsport-v2-espn-live-preview-\$\{GITHUB_RUN_ID\}/);
  assert.match(preview, /workers\/scripts\/\$\{\{ steps\.deploy\.outputs\.name \}\}/);
  assert.doesNotMatch(preview, /workers\/scripts\/factsport-v2-espn-live-sync"/);
});


test('sports due checks share the timestamp captured before network calls', () => {
  const actions = logicApp.resources[0].properties.definition.actions;
  assert.deepEqual(actions.Capture_run_minute, { type: 'Compose', inputs: '@utcNow()', runAfter: {} });
  assert.deepEqual(actions.Run_ESPN_live_sync.runAfter, { Capture_run_minute: ['Succeeded'] });
  for (const name of ['Run_FD_results_due', 'Schedule_refresh_due', 'Competition_snapshots_due']) {
    assert.ok(actions[name].expression.includes("outputs('Capture_run_minute')"));
    assert.ok(!actions[name].expression.includes('utcNow()'));
  }
  assert.deepEqual(actions.Competition_snapshots_due.runAfter.Schedule_refresh_due,
    ['Succeeded', 'Failed', 'Skipped', 'TimedOut']);
});

test('Football-data result lookup uses the Postgres.js parameterized IN-list builder', () => {
  assert.ok(worker.includes('WHERE api_id IN ${sql(chunk)}'));
  assert.ok(!worker.includes('sql.join('));
});


test('unlinked final update rechecks settlement state atomically at write time', () => {
  const start = worker.indexOf('// Unlinked fixtures retain the legacy FD result/live fallback');
  const end = worker.indexOf('      if (decision.action === \'review\') {', start);
  assert.ok(start >= 0 && end > start);
  const finalUpdate = worker.slice(start, end);
  assert.match(finalUpdate, /AND source = 'football-data' AND espn_id IS NULL AND points_distributed = false/);
});

test('live match detail watchdog remains dormant while room frames are fresh',()=>{
 const source=fs.readFileSync('app/providers/MatchLiveProvider.tsx','utf8');
 assert.match(source,/Date\.now\(\)-lastFreshRoomAt\.current<65_000/);
 assert.match(source,/isLive \? 30000 : 60000/);
});
