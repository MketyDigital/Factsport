import test from 'node:test';
import assert from 'node:assert/strict';
import { planEspnCupFixtureImports } from '../lib/ingestion/factsport-espn-cup-fixtures.mjs';
import {
  FACTSPORT_ESPN_CUP_COMPETITIONS,
  FACTSPORT_ESPN_SOCCER_COMPETITIONS,
} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import { readFileSync } from 'node:fs';

const from = Date.parse('2026-12-01T00:00:00Z');
const to = Date.parse('2027-01-10T00:00:00Z');
function event(id, home, away, date = '2026-12-10T18:00:00Z', state = 'pre') {
  return { id: String(id), date, status: { type: { state } }, competitions: [{ competitors: [
    { homeAway: 'home', team: { displayName: home } },
    { homeAway: 'away', team: { displayName: away } },
  ] }] };
}

test('preserves the full legacy ESPN cup and tournament mapping', () => {
  assert.equal(Object.keys(FACTSPORT_ESPN_SOCCER_COMPETITIONS).length, 30);
  assert.equal(Object.keys(FACTSPORT_ESPN_CUP_COMPETITIONS).length, 18);
  assert.equal(FACTSPORT_ESPN_CUP_COMPETITIONS['AFCON'], 'caf.nations');
  assert.equal(FACTSPORT_ESPN_CUP_COMPETITIONS['Europa Conference League'], 'uefa.europa.conf');
  assert.equal(FACTSPORT_ESPN_CUP_COMPETITIONS['Coppa Italia'], 'ita.coppa_italia');
  assert.equal(FACTSPORT_ESPN_CUP_COMPETITIONS['CONCACAF Nations League'], 'concacaf.nations.league');
  assert.equal(Object.hasOwn(FACTSPORT_ESPN_CUP_COMPETITIONS, 'Premier League'), false);
});

test('plans only unmatched scheduled ESPN fixtures with null FD IDs and no scores', () => {
  const plan = planEspnCupFixtureImports([], [event(101, 'Team Alpha', 'Team Beta')], 'AFCON', from, to);
  assert.equal(plan.imports.length, 1);
  assert.deepEqual(plan.imports[0], {
    espn_id: '101', api_id: null, league: 'AFCON', home_team: 'Team Alpha',
    away_team: 'Team Beta', match_date: '2026-12-10T18:00:00.000Z',
    status: 'SCHEDULED', home_logo: null, away_logo: null, source: 'espn',
  });
});

test('does not insert ESPN event when one football-data fixture is a safe candidate', () => {
  const fixture = { id: 'match-1', espn_id: null, source: 'football-data', league: 'AFCON',
    home_team: 'Team Alpha', away_team: 'Team Beta', match_date: '2026-12-10T18:00:00Z',
    status: 'SCHEDULED', points_distributed: false };
  const plan = planEspnCupFixtureImports([fixture], [event(101, 'Team Alpha', 'Team Beta')], 'AFCON', from, to);
  assert.equal(plan.imports.length, 0);
  assert.equal(plan.matchedExistingCount, 1);
});

test('rejects ambiguous, live, fake and out-of-window ESPN fixtures', () => {
  const first = { id: '1', espn_id: null, source: 'football-data', league: 'AFCON',
    home_team: 'Team Alpha', away_team: 'Team Beta', match_date: '2026-12-10T18:00:00Z', status: 'SCHEDULED' };
  const second = { ...first, id: '2', match_date: '2026-12-10T19:00:00Z' };
  const plan = planEspnCupFixtureImports([first, second], [
    event(101, 'Team Alpha', 'Team Beta'), event(102, 'Women FC', 'Side B'),
    event(103, 'Team C', 'Team D', '2026-12-10T20:00:00Z', 'in'),
    event(104, 'Team E', 'Team F', '2027-03-01T20:00:00Z'),
  ], 'AFCON', from, to);
  assert.equal(plan.imports.length, 0);
  assert.equal(plan.ambiguousCount, 1);
  assert.equal(plan.ignoredFake, 1);
  assert.equal(plan.ignoredStatus, 1);
  assert.equal(plan.ignoredOutsideWindow, 1);
});

test('cup writer has no Cron, gates writes, and inserts no score or settlement fields', () => {
  const worker = readFileSync(new URL('../workers/factsport-espn-cup-fixture-sync.mjs', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../wrangler.factsport-espn-cup-fixture-sync.jsonc', import.meta.url), 'utf8'));
  assert.equal(Object.hasOwn(config, 'triggers'), false);
  assert.match(worker, /FACTSPORT_ESPN_CUP_FIXTURES_WRITES_ENABLED !== '1'/);
  assert.match(worker, /ON CONFLICT \(espn_id\) DO NOTHING/);
  assert.match(worker, /FACTSPORT_ESPN_CUP_COMPETITIONS/);
  assert.match(worker, /body\.competition === undefined/);
  assert.match(worker, /unknown_espn_cup_competition/);
  assert.match(worker, /url\.searchParams\.set\('dates', String\(year\)\)/);
  assert.match(worker, /url\.searchParams\.set\('limit', '1000'\)/);
  assert.match(worker, /calendar_year_outside_import_window/);
  assert.match(worker, /calendarYearsChecked: years/);
  assert.match(worker, /responseHint/);
  assert.match(worker, /diagnosticStage === 'provider'/);
  assert.match(worker, /diagnosticStage === 'database'/);
  assert.match(worker, /diagnosticStage === 'fixtures'/);
  assert.match(worker, /status IN \('SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED'\)/);
  assert.doesNotMatch(worker, /status = ANY\(\$\{sql\.array/);
  assert.doesNotMatch(worker, /Cache-Control: 'no-cache'/);
  assert.doesNotMatch(worker.match(/INSERT INTO public\.matches \([\s\S]*?\) VALUES/)?.[0] || '', /home_score|away_score|points_distributed/);
});

test('staging bootstrap grants only espn_id INSERT to the existing schedule writer', () => {
  const grant = readFileSync(new URL('../workers/factsport-espn-cup-role-grant.ts', import.meta.url), 'utf8');
  const bootstrap = readFileSync(new URL('../workers/factsport-writer-bootstrap.ts', import.meta.url), 'utf8');
  assert.match(grant, /GRANT INSERT \(espn_id\)[\s\S]*factsport_v2_schedule_writer/);
  assert.match(grant, /can_update_espn_id[\s\S]*can_insert_home_score[\s\S]*can_update_settlement[\s\S]*can_delete_matches/);
  assert.match(grant, /current_database\(\)[\s\S]*current_user/);
  assert.match(bootstrap, /api_id, espn_id, league, home_team, away_team/);
  assert.match(bootstrap, /'public\.matches','espn_id','UPDATE'\) AS can_change_espn_link/);
});


test('cup fixture preview uses a unique temporary Worker, never the persistent scheduler target', () => {
  const preview = readFileSync(new URL('../.github/workflows/v2-espn-cup-fixture-preview.yml', import.meta.url), 'utf8');
  assert.ok(preview.includes('factsport-v2-espn-cup-preview-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}'));
  assert.ok(preview.includes('workers/scripts/${{ steps.deploy.outputs.name }}'));
  assert.ok(!preview.includes('workers/scripts/factsport-v2-espn-cup-fixture-sync"'));
  assert.ok(!preview.includes('deploy --config wrangler.factsport-espn-cup-fixture-sync.jsonc'));
});
