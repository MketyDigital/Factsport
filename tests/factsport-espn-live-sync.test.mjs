import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalJson, decideEspnLiveUpdate, planEspnFixtureLinks } from '../lib/ingestion/factsport-espn-live-sync.mjs';

const kickoff = '2026-12-05T12:30:00.000Z';
function fixture(overrides = {}) {
  return { id: 'fixture-a', espn_id: null, source: 'football-data', league: 'Premier League',
    home_team: 'Arsenal FC', away_team: 'Chelsea', match_date: kickoff,
    status: 'SCHEDULED', points_distributed: false, home_score: null, away_score: null, ...overrides };
}
function event(overrides = {}) {
  return { id: '123456', date: kickoff, status: { type: { state: 'in', displayClock: '24:10' } },
    competitions: [{ competitors: [
      { homeAway: 'home', team: { displayName: 'Arsenal' }, score: '1' },
      { homeAway: 'away', team: { displayName: 'Chelsea' }, score: '0' },
    ] }], ...overrides };
}

test('canonical JSON compares PostgreSQL JSONB values independent of object key order', () => {
  assert.equal(canonicalJson({ b: 2, a: { y: 4, x: 3 } }), canonicalJson({ a: { x: 3, y: 4 }, b: 2 }));
  assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
});

test('links one exact fixture and event conservatively', () => {
  const plan = planEspnFixtureLinks([fixture()], [event()], 'Premier League');
  assert.equal(plan.links.length, 1);
  assert.equal(plan.links[0].fixture.id, 'fixture-a');
  assert.equal(plan.links[0].event.espn_id, '123456');
  assert.equal(plan.ambiguous, 0);
});

test('does not link when two fixtures match the same event', () => {
  const plan = planEspnFixtureLinks([fixture(), fixture({ id: 'fixture-b' })], [event()], 'Premier League');
  assert.equal(plan.links.length, 0);
  assert.equal(plan.ambiguous, 1);
});

test('does not reuse an ESPN event already linked in the same group', () => {
  const plan = planEspnFixtureLinks([fixture({ id: 'linked', espn_id: '123456' }), fixture({ id: 'open' })], [event()], 'Premier League');
  assert.equal(plan.links.length, 0);
});

test('applies live score and status only for the linked ESPN identity', () => {
  const decision = decideEspnLiveUpdate({ espn_id: '123456', status: 'SCHEDULED', home_score: null, away_score: null },
    { espn_id: '123456', status: 'LIVE', home_score: 1, away_score: 0 });
  assert.deepEqual(decision, { action: 'apply', changes: { status: 'LIVE', home_score: 1, away_score: 0 } });
});

test('keeps unknown live scores unknown while accepting the live status', () => {
  const decision = decideEspnLiveUpdate({ espn_id: '123456', status: 'SCHEDULED', home_score: null, away_score: null },
    { espn_id: '123456', status: 'LIVE', home_score: null, away_score: null });
  assert.deepEqual(decision, { action: 'apply', changes: { status: 'LIVE' } });
});

test('rejects a finished event with missing score values', () => {
  assert.deepEqual(decideEspnLiveUpdate({ espn_id: '123456', status: 'LIVE', home_score: 1, away_score: 0 },
    { espn_id: '123456', status: 'FT', home_score: null, away_score: 0 }),
  { action: 'ignore', reason: 'finished-without-complete-score' });
});

test('sends a disagreement with an already final score to review', () => {
  assert.deepEqual(decideEspnLiveUpdate({ espn_id: '123456', status: 'FT', home_score: 1, away_score: 0 },
    { espn_id: '123456', status: 'FT', home_score: 2, away_score: 0 }),
  { action: 'review', reason: 'final-score-disagreement' });
});

test('does not roll a final match back to a live provider status', () => {
  assert.deepEqual(decideEspnLiveUpdate({ espn_id: '123456', status: 'FT', home_score: 1, away_score: 0 },
    { espn_id: '123456', status: 'LIVE', home_score: 1, away_score: 0 }),
  { action: 'ignore', reason: 'terminal-status-regression' });
});

test('ESPN worker has no Cron and fails closed to dry-run until an explicit write flag is set', () => {
  const worker = readFileSync(new URL('../workers/factsport-espn-live-sync.mjs', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../wrangler.factsport-espn-live-sync.jsonc', import.meta.url), 'utf8'));
  assert.equal(Object.hasOwn(config, 'triggers'), false);
  assert.match(worker, /FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED !== '1'/);
  assert.match(worker, /body\.dryRun !== false/);
  assert.match(worker, /writesPerformed: dryRun \? 0/);
  assert.match(worker, /current_user AS role/);
  assert.match(worker, /url\.searchParams\.set\('limit', '1000'\)/);
  assert.doesNotMatch(worker.slice(worker.indexOf('async function handleFootballDataResultSync')), /url\.searchParams\.set\('limit'/);
  assert.match(worker, /providerPayload\.matches\.length === FOOTBALL_DATA_RESULT_LIMIT/);
  assert.match(worker, /footballDataResultWindow\(now, body\.dryRun !== false\)/);
  assert.doesNotMatch(worker, /ANY\(\$\{sql\.array\(/);
  assert.match(worker, /status IN \('SCHEDULED', 'TBD', 'PRE', 'PRE_MATCH', 'TIMED', 'LIVE'/);
  assert.match(worker, /linkCandidates/);
  assert.match(worker, /kickoffDeltaMinutes/);
  assert.match(worker, /fixtureHomeScore/);
  assert.match(worker, /fixtureAwayScore/);
  assert.match(worker, /\['LIVE', 'HT', 'FT'\]\.includes\(event\.status\)/);
});

test('Logic Apps sports sync is disabled by default and keeps bearer inputs and outputs secure', () => {
  const template = JSON.parse(readFileSync(new URL('../infra/azure/logic-app-media-sports-sync-staging.json', import.meta.url), 'utf8'));
  const workflow = template.resources[0].properties.definition;
  const actions = workflow.actions;
  assert.equal(template.parameters.enabled.defaultValue, false);
  assert.match(template.parameters.enabled.metadata.description, /both Cloudflare schedule and competition snapshot Crons are retired/);
  assert.equal(workflow.triggers.EveryMinute.recurrence.interval, 1);
  assert.match(actions.Schedule_refresh_due.expression, /'00'/);
  assert.equal(actions.Schedule_refresh_due.actions.Refresh_FD_competitions.operationOptions, 'Sequential');
  assert.equal(actions.Schedule_refresh_due.actions.Refresh_FD_competitions.foreach.length, 12);
  const scheduleActions = actions.Schedule_refresh_due.actions;
  assert.equal(scheduleActions.Refresh_FD_competitions.actions.Wait_between_provider_calls.inputs.interval.count, 8);
  assert.deepEqual(scheduleActions.Refresh_FD_competitions.foreach,
    ['CL', 'PPL', 'PL', 'DED', 'BL1', 'FL1', 'SA', 'PD', 'ELC', 'BSA', 'WC', 'EC']);
  assert.deepEqual(scheduleActions.Refresh_FD_competitions.actions.Import_schedule.inputs.retryPolicy,
    { type: 'none' });
  assert.deepEqual(scheduleActions.Refresh_FD_competitions.actions.Wait_between_provider_calls.runAfter,
    { Import_schedule: ['Succeeded', 'Failed', 'TimedOut'] });
  const cupImports = scheduleActions.Import_ESPN_only_cup_fixtures;
  assert.equal(cupImports.type, 'Foreach');
  assert.equal(cupImports.operationOptions, 'Sequential');
  assert.equal(cupImports.foreach.length, 18);
  assert.deepEqual(cupImports.runAfter, { Refresh_FD_competitions: ['Succeeded'] });
  const cupYearImports = cupImports.actions.Import_ESPN_cup_year;
  assert.equal(cupYearImports.type, 'Foreach');
  assert.equal(cupYearImports.operationOptions, 'Sequential');
  assert.match(cupYearImports.foreach, /addDays\(utcNow\(\),-3\)/);
  assert.match(cupYearImports.foreach, /addDays\(utcNow\(\),35\)/);
  const cupAction = cupYearImports.actions.Import_ESPN_cup_competition;
  assert.deepEqual(cupAction.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.equal(cupAction.inputs.body.dryRun, false);
  assert.equal(cupAction.inputs.body.competition, "@{items('Import_ESPN_only_cup_fixtures')}");
  assert.equal(cupAction.inputs.body.calendarYear, "@{items('Import_ESPN_cup_year')}");
  assert.equal(cupYearImports.actions.Wait_between_ESPN_cup_years.inputs.interval.count, 2);
  assert.match(actions.Competition_snapshots_due.expression, /'00'/);
  assert.match(actions.Competition_snapshots_due.expression, /'30'/);
  assert.equal(actions.Run_FD_results_due.type, 'If');
  assert.match(actions.Run_FD_results_due.expression, /'00'.*'05'.*'55'/);
  assert.deepEqual(actions.Run_FD_results_due.runAfter, { Run_ESPN_live_sync: ['Succeeded'] });
  assert.deepEqual(actions.Run_FD_results_due.actions.Verify_Football_data_final_results.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.deepEqual(actions.Run_FD_results_due.actions.Verify_Football_data_final_results.inputs.retryPolicy, { type: 'none' });
  assert.deepEqual(actions.Run_FD_results_due.actions.Wait_between_FD_result_and_schedule.runAfter,
    { Verify_Football_data_final_results: ['Succeeded', 'Failed', 'TimedOut'] });
  assert.equal(actions.Run_FD_results_due.actions.Wait_between_FD_result_and_schedule.inputs.interval.count, 8);
  const competitionSnapshots = actions.Competition_snapshots_due.actions.Refresh_competition_snapshots;
  assert.equal(competitionSnapshots.type, 'Foreach');
  assert.equal(competitionSnapshots.operationOptions, 'Sequential');
  assert.equal(competitionSnapshots.foreach.length, 10);
  assert.deepEqual(competitionSnapshots.actions.Refresh_competition_snapshot.inputs.retryPolicy, { type: 'none' });
  assert.deepEqual(competitionSnapshots.actions.Wait_between_competition_calls.runAfter,
    { Refresh_competition_snapshot: ['Succeeded', 'Failed', 'TimedOut'] });
  assert.deepEqual(competitionSnapshots.actions.Refresh_competition_snapshot.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.equal(competitionSnapshots.actions.Wait_between_competition_calls.inputs.interval.count, 8);
  assert.deepEqual(actions.Run_ESPN_live_sync.runtimeConfiguration.secureData.properties, ['inputs', 'outputs']);
  assert.equal(actions.Run_ESPN_live_sync.inputs.body.dryRun, false);
  assert.deepEqual(actions.Capture_run_minute, { type: 'Compose', inputs: '@utcNow()', runAfter: {} });
  assert.deepEqual(actions.Run_ESPN_live_sync.runAfter, { Capture_run_minute: ['Succeeded'] });
  assert.deepEqual(actions.Schedule_refresh_due.runAfter, {
    Run_FD_results_due: ['Succeeded', 'Failed', 'Skipped', 'TimedOut'],
  });
  assert.deepEqual(actions.Competition_snapshots_due.runAfter, {
    Schedule_refresh_due: ['Succeeded', 'Failed', 'Skipped', 'TimedOut'],
  });
  assert.equal(workflow.parameters.competitionSyncToken.type, 'SecureString');
  assert.equal(workflow.parameters.espnCupSyncToken.type, 'SecureString');
  assert.equal(workflow.parameters.footballDataResultToken.type, 'SecureString');
});

test('late live linking requires exact aliases, matching current scores and a tight kickoff window',()=>{
 const live=fixture({status:'LIVE',home_score:1,away_score:0});
 assert.equal(planEspnFixtureLinks([live],[event()],'Premier League').links.length,1);
 for(const f of [{...live,home_score:2},{...live,points_distributed:true},{...live,final_result_provider:'football-data'},{...live,match_date:'2026-12-05T12:46:00.000Z'},{...live,status:'FT'}])assert.equal(planEspnFixtureLinks([f],[event()],'Premier League').links.length,0);
 assert.equal(planEspnFixtureLinks([live],[event({status:{type:{state:'pre'}}})],'Premier League').links.length,0);
});
