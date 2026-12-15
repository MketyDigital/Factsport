import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const worker = fs.readFileSync(new URL('../workers/factsport-competition-sync.mjs', import.meta.url), 'utf8');
const provisioner = fs.readFileSync(new URL('../workers/factsport-competition-role-provision.ts', import.meta.url), 'utf8');
const config = fs.readFileSync(new URL('../wrangler.factsport-competition-sync.jsonc', import.meta.url), 'utf8');
const logicApp = fs.readFileSync(new URL('../infra/azure/logic-app-media-sports-sync-staging.json', import.meta.url), 'utf8');

test('competition snapshots use a separate Hyperdrive login and the Logic Apps staging scheduler', () => {
  assert.match(config, /"name": "factsport-v2-competition-sync"/);
  assert.doesNotMatch(config, /"crons"\s*:/);
  assert.match(logicApp, /Competition_snapshots_due/);
  assert.ok(logicApp.includes('/__internal/competition-sync'));
  assert.match(config, /"binding": "FACTSPORT_HYPERDRIVE"/);
  assert.match(worker, /current_user = 'factsport_v2_competition_app'/);
  assert.match(worker, /pg_has_role\(current_user, 'factsport_v2_competition_writer', 'USAGE'\)/);
  assert.match(worker, /can_update_matches === false/);
  assert.match(worker, /can_delete_matches === false/);
  assert.match(worker, /standings_snapshot_index_ready === true/);
  assert.match(worker, /standings_multirow_index_ready === true/);
});

test('competition sync writes standings only and never calls the paid scorer endpoint or match-result writer', () => {
  assert.match(worker, /INSERT INTO public\.competition_standings/);
  assert.doesNotMatch(worker, /\/scorers|normalizeFootballDataScorers|saveScorers|INSERT INTO public\.competition_player_stats/);
  assert.doesNotMatch(worker, /INSERT INTO public\.matches|UPDATE public\.matches/);
  assert.match(worker, /sql\.begin\(async tx =>/);
  assert.match(worker, /normalizeFootballDataStandings/);
  assert.match(worker, /FACTSPORT_COMPETITION_PREFLIGHT_TOKEN/);
  assert.match(worker, /normalizeEspnStandings/);
  assert.match(worker, /STANDINGS_COMPETITIONS = new Set\(\[[\s\S]*'PPL', 'PL', 'DED', 'ELC', 'PD', 'BL1', 'SA', 'FL1', 'BSA', 'CL'/);
  assert.match(worker, /const espnUrl = `https:\/\/site\.api\.espn\.com\/apis\/v2\/sports\/soccer\/\$\{ESPN_COMPETITIONS\[code\]\}\/standings`/);
  assert.match(worker, /standings\.source = standingsSource/);
  assert.match(worker, /team_crest = COALESCE\(excluded\.team_crest,public\.competition_standings\.team_crest\)/);
  assert.match(worker, /\$\{row\.team_crest\}/);
  assert.ok(worker.includes('async function saveSnapshots(sql, snapshots)'));
  assert.ok(worker.includes('const saved = await saveSnapshots(sql, loaded.map(item => item.snapshot))'));
  assert.ok(worker.includes('const valid = loaded.every(item => item.snapshot !== null && !item.result.error)'));
  assert.ok(worker.includes('STANDINGS_COMPETITIONS.has(code)'));
  assert.ok(worker.includes('PROVIDER_REQUEST_SPACING_MS = 8000'));
  const definition = JSON.parse(logicApp).resources[0].properties.definition;
  const refresh = definition.actions.Competition_snapshots_due.actions.Refresh_competition_snapshots;
  assert.equal(refresh.foreach.length, 10);
  assert.equal(refresh.operationOptions, 'Sequential');
  assert.deepEqual(refresh.actions.Refresh_competition_snapshot.inputs.retryPolicy, { type: 'none' });
  assert.equal(refresh.actions.Wait_between_competition_calls.inputs.interval.count, 8);
  assert.deepEqual(refresh.actions.Wait_between_competition_calls.runAfter,
    { Refresh_competition_snapshot: ['Succeeded', 'Failed', 'TimedOut'] });
});

test('manual sync is authenticated, read-only in dry-run mode, and reports counts only', () => {
  assert.match(worker, /__internal\/competition-sync/);
  assert.match(worker, /tokenMatches/);
  assert.match(worker, /body\.dryRun === true/);
  assert.ok(worker.includes('dryRun\n        ? loaded.map(item => item.result)'));
  assert.ok(worker.includes('PROVIDER_REQUEST_SPACING_MS = 8000'));
  assert.match(worker, /standingsRows: Number\(counts\.standings_rows\)/);
  assert.doesNotMatch(worker, /player_name:\s*row|team_name:\s*row/);
});

test('role provisioner validates exact admin database and grants only isolated writer membership', () => {
  assert.match(provisioner, /current_database\(\) AS database, current_user AS connected_as/);
  assert.match(provisioner, /identity\.database !== 'factsport_v2'/);
  assert.match(provisioner, /identity\.connected_as !== 'mketydbadmin'/);
  assert.match(provisioner, /GRANT factsport_v2_competition_writer TO factsport_v2_competition_app/);
  assert.match(provisioner, /can_update_matches === false/);
  assert.match(provisioner, /can_delete_matches === false/);
  assert.match(provisioner, /CONNECTION LIMIT 3/);
  assert.ok(provisioner.includes('Preserve the password already stored in the dedicated Hyperdrive.'));
  assert.ok(provisioner.includes('GRANT SELECT ON public.public_competition_standings'));
  assert.ok(provisioner.includes('can_read_standings_inventory === true'));
});
