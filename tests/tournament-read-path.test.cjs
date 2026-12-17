const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const hub = read('app/tournaments/page.tsx');
const detail = read('app/tournaments/[league]/page.tsx');
const liveStandings = read('app/components/LiveStandings.tsx');
const matchesRoute = read('app/api/competitions/matches/route.ts');
const standingsRoute = read('app/api/cache/standings/route.ts');
const matchesAdapter = read('lib/adapters/postgres-matches.ts');

test('tournaments root is a directory rather than a route expecting a missing league parameter', () => {
  assert.ok(hub.includes('export default async function TournamentsPage'));
  assert.ok(hub.includes('listCurrentCompetitionDirectory'));
  assert.ok(hub.includes('encodeURIComponent(competition.name)'));
  assert.ok(!hub.includes('createClient'));
  assert.match(hub, /focus-visible:ring-2 focus-visible:ring-blue-700/);
  assert.match(hub, /motion-safe:hover:-translate-y-0\.5/);
  assert.doesNotMatch(hub, /<div className="mb-6">\s*<\/div>/);
});

test('tournament detail uses the base PostgreSQL match reader when enabled', () => {
  assert.ok(detail.includes('listPostgresLeagueMatches'));
  assert.ok(detail.includes("FACTSPORT_MATCHES_BACKEND !== 'postgres'"));
  assert.ok(!detail.toLowerCase().includes('supabase'));
  assert.ok(detail.includes('notFound()'));
  assert.ok(detail.includes('listPostgresLeagueMatches(leagueName, 1000, selectedEdition)'));
  assert.ok(detail.includes('listPostgresLeagueEditions(leagueName)'));
  assert.ok(detail.includes('editionManagedByPage'));
  assert.ok(detail.includes('editionCount > matches.length'));
  assert.ok(matchesAdapter.includes('max(season) FROM public.matches'));
  assert.match(matchesAdapter,/GROUP BY 1/);
  assert.ok(detail.includes('Fixture season'));
  assert.ok(detail.includes("'Status unconfirmed'"));
  assert.ok(!detail.includes('Official Tie-Breakers'));
  assert.ok(!detail.includes('Ongoing'));
  assert.ok(matchesAdapter.includes('export async function listPostgresLeagueMatches'));
});

test('live standings obtains matches and standings from same-origin APIs without browser database access', () => {
  assert.ok(liveStandings.includes('/api/competitions/matches?league='));
  assert.ok(liveStandings.includes('/api/cache/standings?league='));
  assert.ok(!liveStandings.includes('createClient'));
  assert.ok(!liveStandings.includes('NEXT_PUBLIC_SUPABASE_URL'));
  assert.ok(liveStandings.includes('setInterval'));
  assert.match(liveStandings, /const selectedStageRef = useRef<string>\(''\)/);
  assert.match(liveStandings, /aria-pressed=\{currentStageToRender === stg\}/);
  assert.match(liveStandings, /focus-visible:ring-2 focus-visible:ring-blue-700/);
  assert.match(liveStandings, /const parseSafeScore =/);
  assert.match(liveStandings, /Date unavailable/);
  assert.match(liveStandings, /Venue unavailable/);
  assert.doesNotMatch(liveStandings, /Stadium Arena/);
  assert.match(liveStandings, /\}, \[leagueName, edition\]\);/);
});

test('competition endpoints expose bounded, narrow public projections', () => {
  assert.ok(matchesRoute.includes('listPostgresLeagueMatches'));
  assert.ok(matchesRoute.includes('listPostgresLeagueMatches(league, 1000, edition)'));
  assert.ok(!matchesRoute.toLowerCase().includes('supabase'));
  assert.ok(matchesAdapter.includes('SELECT id, api_id, espn_id, home_team'));
  assert.ok(standingsRoute.includes('listCurrentCompetitionStandings'));
  assert.ok(standingsRoute.includes('listCurrentCompetitionStandings(leagueCode)'));
  assert.ok(!standingsRoute.toLowerCase().includes('supabase'));
  assert.ok(standingsRoute.includes('PUBLIC_MEDIA_STANDINGS_CODES'));
});
