const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const catalog = read('lib/media/competition-catalog.ts');

test('public tournament catalog covers ESPN events and the additional Free-tier leagues exactly once', async () => {
  const { FACTSPORT_ESPN_SOCCER_COMPETITIONS } = await import('../lib/ingestion/factsport-espn-reconciliation.mjs');
  const names = [...catalog.matchAll(/^\s*\{ name: '([^']+)'/gm)].map(match => match[1]);
  assert.equal(names.length, 30);
  assert.equal(new Set(names).size, names.length);
  for (const name of Object.keys(FACTSPORT_ESPN_SOCCER_COMPETITIONS)) assert.ok(names.includes(name), name);
  for (const name of ['Primeira Liga', 'Eredivisie', 'Championship', 'Campeonato Brasileiro Série A']) {
    assert.ok(names.includes(name), name);
  }
});

test('tournament hub, detail route, matches API and live directory share the catalog', () => {
  const hub = read('app/tournaments/page.tsx');
  const detail = read('app/tournaments/[league]/page.tsx');
  const matchesApi = read('app/api/competitions/matches/route.ts');
  const live = read('app/live/page.tsx');
  const matchGroup = read('app/components/LeagueMatchGroup.tsx');
  assert.match(hub, /PUBLIC_MEDIA_COMPETITIONS\.map/);
  assert.match(detail, /getPublicMediaCompetition\(leagueName\)/);
  assert.match(matchesApi, /PUBLIC_MEDIA_COMPETITION_NAMES\.has\(league\)/);
  assert.match(live, /PUBLIC_MEDIA_COMPETITIONS\.map/);
  assert.match(matchGroup, /hasPublicMediaKnockoutBracket\(cleanLeagueName\)/);
});

test('standings links and requests cover all ten supported competition tables', () => {
  const standings = [...catalog.matchAll(/standingsCode: '([^']+)'/g)].map(match => match[1]);
  const detail = read('app/tournaments/[league]/page.tsx');
  const liveStandings = read('app/components/LiveStandings.tsx');
  const miniStandings = read('app/components/MiniStandings.tsx');
  const standingsPage = read('app/standings/page.tsx');
  assert.deepEqual(standings, ['PL', 'PPL', 'DED', 'ELC', 'PD', 'BL1', 'SA', 'FL1', 'BSA', 'CL']);
  assert.match(detail, /PUBLIC_MEDIA_STANDINGS_NAMES\.has\(leagueName\)/);
  assert.match(liveStandings, /getPublicMediaCompetition\(cleanLeague\)\?\.standingsCode/);
  assert.match(liveStandings, /hasPublicMediaKnockoutBracket\(cleanLeagueName\)/);
  assert.match(miniStandings, /getPublicMediaCompetition\(leagueName\)/);
  assert.match(miniStandings, /competition \? 'View competition' : 'Browse competitions'/);
  assert.doesNotMatch(miniStandings, /'Champions League': 'CL'/);
  assert.match(standingsPage, /if \(hasRequestedLeague && !isSupportedLeague\) notFound\(\)/);
});
