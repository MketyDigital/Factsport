const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const home = read('app/page.tsx');
const highlightsPage = read('app/highlights/page.tsx');
const dashboard = read('app/components/HomeDashboardClient.tsx');
const standings = read('app/components/MiniStandings.tsx');
const announcement = read('app/components/PublicMediaAnnouncement.tsx');
const settingsRoute = read('app/api/settings/route.ts');
const highlights = read('app/components/HighlightsSlider.tsx');
const homepageAdapter = read('lib/adapters/postgres-homepage.ts');
const dbClient = read('lib/adapters/postgres-client.ts');
const matchesAdapter = read('lib/adapters/postgres-matches.ts');
const editorialAdapter = read('lib/adapters/postgres-editorial.ts');

test('homepage uses PostgreSQL views for featured matches and rights-cleared highlights', () => {
  assert.ok(home.includes("FACTSPORT_HOMEPAGE_BACKEND === 'postgres'"));
  assert.ok(home.includes('listPublicMatchHighlights(5)'));
  assert.ok(home.includes('listPublicFeaturedMatches'));
  assert.ok(home.includes('listPostgresMatchesWindow'));
  assert.ok(home.includes('const getSupabase = () =>'));
  assert.ok(home.includes('image_url: row.hero_media_key'));
  assert.match(homepageAdapter, /is_admin_featured/);
  assert.match(homepageAdapter, /ORDER BY is_admin_featured DESC/);
  assert.match(homepageAdapter, /OR is_admin_featured = true/);
  assert.match(dashboard, /m\.is_admin_featured === true \|\|/);
});

test('homepage isolates PostgreSQL read failures and distinguishes unavailable fixtures from an empty schedule', () => {
  assert.match(home, /const safePostgresList = async/);
  assert.match(home, /safePostgresList\(\(\) => listPublicEditorialArticles/);
  assert.match(home, /safePostgresList\(\(\) => listPublicMatchHighlights/);
  assert.match(home, /safePostgresList\(\(\) => listPublicFeaturedMatches/);
  assert.match(home, /catch \{\s*matchDataUnavailable = true;/);
  assert.match(home, /matchDataUnavailable=\{matchDataUnavailable\}/);
  assert.match(dashboard, /matchDataUnavailable \? \([\s\S]*Fixture data could not be loaded right now/);
  assert.match(dashboard, /No fixtures available right now/);
});

test('public Media settings remain scoped while homepage fixtures render independently', () => {
  assert.ok(!dashboard.includes("fetch('/api/settings')"));
  assert.ok(!dashboard.includes('featuredMatchId'));
  assert.ok(announcement.includes("fetch('/api/settings'"));
  assert.ok(!dashboard.includes('createClient'));
  assert.ok(!dashboard.includes("from('site_settings')"));
  assert.ok(settingsRoute.includes("mediaBackend === 'postgres'") && settingsRoute.includes('getPublicHomepageSettings'));
  assert.ok(!settingsRoute.includes('getPublicPredictionAffiliateSettings'));
  assert.ok(settingsRoute.includes('featured_match_id'));
  assert.ok(settingsRoute.includes('featured_match_id:social_config->>featured_match_id'));
  assert.ok(!settingsRoute.includes("select('*')"));
});

test('mini standings has a PostgreSQL season-aware read path', () => {
  assert.ok(standings.includes('listCurrentCompetitionStandings'));
  assert.ok(standings.includes("FACTSPORT_COMPETITIONS_BACKEND === 'postgres'"));
  assert.ok(standings.includes("process.env.NODE_ENV !== 'development'"));
  assert.ok(standings.includes("await import('@supabase/supabase-js')"));
  assert.doesNotMatch(standings, /import \{ createClient \} from '@supabase\/supabase-js'/);
});

test('homepage standings snapshots do not imply movement rules and retain accessible empty states', () => {
  assert.match(standings, /<table className=/);
  assert.match(standings, /<caption className="sr-only">/);
  assert.match(standings, /<th scope="row"/);
  assert.match(standings, /scope="col"/);
  assert.match(standings, /Number\.isSafeInteger\(number\)/);
  assert.match(standings, /This competition uses groups and knockout stages/);
  assert.match(standings, /getPublicMediaCompetition\(leagueName\)/);
  assert.match(standings, /View competition/);
  assert.match(standings, /No standings table is configured for this competition\./);
  assert.match(standings, /Standings are not available right now\./);
  assert.match(standings, /View full standings/);
  assert.doesNotMatch(standings, /LEAGUE_MAP\[leagueName\] \|\| 'PL'/);
  assert.doesNotMatch(standings, /process\.env\.NODE_ENV !== 'development'\) return null/);
  assert.doesNotMatch(standings, /isRelegation|team\.position <= 4|bg-red-50\/30|text-red-500/);
  assert.doesNotMatch(dashboard, /aria-label="Loading match center"/);
  assert.match(dashboard, /buildDashboard\(globalMatches, featuredMatches, selectedLeague, new Date\(initialNow\), true\)/);
  assert.match(dashboard, /No fixtures available right now/);
  assert.doesNotMatch(dashboard, />Season Break</);
});

test('highlight cards use public R2 thumbnails and stable highlight identifiers', () => {
  assert.ok(highlights.includes('item.thumbnail_url'));
  assert.ok(highlights.includes('item.canonical_url || `/match/${item.id}`'));
  assert.ok(highlights.includes('noopener noreferrer'));
  assert.ok(highlights.includes('item.highlight_id || item.id'));
  assert.ok(homepageAdapter.includes('FROM public.public_match_highlights'));
  assert.ok(homepageAdapter.includes('FROM public.public_featured_matches'));
  assert.ok(homepageAdapter.includes('FROM public.public_competition_standings'));
  assert.ok(homepageAdapter.includes('FROM public.public_homepage_settings'));
});

test('domain adapters use request-scoped Hyperdrive clients and prepared static SQL', () => {
  assert.ok(dbClient.includes('withFactsportPostgres'));
  assert.ok(dbClient.includes('max: 1'));
  assert.ok(dbClient.includes('FACTSPORT_HYPERDRIVE'));
  assert.ok(dbClient.includes('await sql.end({ timeout: 1 })'));
  assert.ok(!dbClient.includes('let client: ReturnType<typeof postgres>'));
  for (const adapter of [matchesAdapter, editorialAdapter, homepageAdapter]) {
    assert.ok(adapter.includes('withFactsportPostgres'));
    assert.ok(!adapter.includes('getFactsportPostgres'));
    assert.ok(!adapter.includes('sql.unsafe('));
  }
  const baseWindow = matchesAdapter.slice(matchesAdapter.indexOf('export async function listPostgresMatchesWindow'), matchesAdapter.indexOf('export async function getPostgresTeamForm'));
  assert.ok(baseWindow.includes('FROM public.matches'));
  assert.ok(!baseWindow.includes('season'));
  assert.ok(matchesAdapter.includes('AND season ='));
  assert.ok(matchesAdapter.includes('::timestamptz'));
});

test('full highlights page supports PostgreSQL pagination and rights-cleared source links', () => {
  assert.ok(highlightsPage.includes("FACTSPORT_HIGHLIGHTS_BACKEND === 'postgres'"));
  assert.ok(highlightsPage.includes('listPublicHighlightLeagues'));
  assert.ok(highlightsPage.includes('countPublicMatchHighlights'));
  assert.ok(highlightsPage.includes('listPublicMatchHighlightsPage'));
  assert.ok(highlightsPage.includes('item.canonical_url ||'));
  assert.ok(highlightsPage.includes('item.thumbnail_url'));
  assert.ok(highlightsPage.includes('serializeJsonLd(jsonLd)'));
  assert.ok(homepageAdapter.includes('public_match_highlights'));
});
