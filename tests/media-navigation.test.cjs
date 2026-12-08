const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const header = read('app/components/SiteHeader.tsx');
const layout = read('app/layout.tsx');
const home = read('app/page.tsx');
const matches = read('app/matches/page.tsx');

test('shared public header presents Media routes and keeps Prediction navigation separate', () => {
  for (const href of ['/', '/matches', '/live', '/standings', '/tournaments', '/news', '/highlights']) {
    assert.ok(header.includes(`href: '${href}'`), `expected public Media navigation route ${href}`);
  }
  assert.match(header, /aria-label="Media navigation"/);
  assert.match(header, /aria-current=\{active \? 'page' : undefined\}/);
  assert.doesNotMatch(header, /href: ['"]\/(login|register|dashboard|leaderboard|vip|how-to-play)/);
  assert.match(layout, /const application = isPrivateProductHost\s*\? children/);
});

test('private Prediction hostname gets its own root and does not query Media homepage data', () => {
  const privateBranch = home.indexOf('if (await isPrivateProductRequest()) return <PredictionEntryPage />;');
  const mediaRead = home.indexOf('getHomepageData(selectedLeague)');
  assert.ok(privateBranch >= 0, 'expected host-specific Prediction root');
  assert.ok(mediaRead > privateBranch, 'private root must return before Media homepage data is loaded');
  assert.match(home, /title: 'FactSport Predict \| Match Predictions'/);
  assert.match(home, /robots: \{ index: false, follow: false/);
  assert.match(home, /href="\/login"/);
  assert.match(home, /href="\/register"/);
  assert.match(home, /href="\/matches"/);
  assert.match(home, /Play free predictions without an account/);
});


test('match browser back control has an accessible name', () => {
  assert.match(matches, /<Link href="\/" aria-label="Back to FactSport home"[^>]*><ChevronLeft[^>]*aria-hidden="true"/);
});

test('team match filter clear control is named and date headers meet contrast threshold', () => {
  const matchesClient = read('app/components/MatchesClientView.tsx');
  assert.match(matchesClient, /href="\/matches" aria-label="Clear team filter"[^>]*><X[^>]*aria-hidden="true"/);
  assert.match(matchesClient, /text-slate-600 uppercase tracking-widest">\{dateKey\}/);
});

test('homepage league controls expose the current league and keyboard-operable tabs', () => {
  const dashboard = read('app/components/HomeDashboardClient.tsx');
  assert.match(dashboard, /<nav aria-label="Match center leagues"/);
  assert.match(dashboard, /aria-current=\{!selectedLeague \? 'page' : undefined\}/);
  assert.match(dashboard, /aria-current=\{selectedLeague === league \? 'page' : undefined\}/);
  assert.match(dashboard, /role="tablist" aria-label=\{`\$\{selectedLeague\} match center`\}/);
  assert.equal((dashboard.match(/role="tab"/g) || []).length, 2);
  assert.match(dashboard, /aria-selected=\{leagueTab === 'matches'\} aria-controls=\{matchesPanelId\}/);
  assert.match(dashboard, /aria-selected=\{leagueTab === 'table'\} aria-controls=\{standingsPanelId\}/);
  assert.match(dashboard, /event\.key === 'ArrowRight'/);
  assert.match(dashboard, /event\.key === 'ArrowLeft'/);
  assert.match(dashboard, /event\.key === 'Home'/);
  assert.match(dashboard, /event\.key === 'End'/);
  assert.match(dashboard, /role=\{selectedLeague \? 'tabpanel' : undefined\}/);
  assert.match(dashboard, /focus-visible:outline/);
});

test('featured matches use a named section and do not invent a missing live clock', () => {
  const hero = read('app/components/HeroMatchCards.tsx');
  assert.match(hero, /<section className=.*aria-labelledby=\{featuredMatchesHeadingId\}/);
  assert.match(hero, /role="region" aria-label="Featured match cards" tabIndex=\{0\}/);
  assert.match(hero, /isLive && !isCalmLiveStatus && match\.displayClock/);
  assert.doesNotMatch(hero, /ON GOING/);
});

test('homepage quick links form a named, keyboard-visible and reduced-motion-safe navigation region', () => {
  const homePage = read('app/page.tsx');
  const start = homePage.indexOf('<nav aria-label="Explore FactSport"');
  const end = homePage.indexOf('</nav>', start);
  assert.ok(start >= 0 && end > start);
  const quickLinks = homePage.slice(start, end);
  for (const href of ['href="/matches"', 'href="/standings"', 'href="/news"', 'href="https://youtube.com/@factsportlive"']) {
    assert.ok(quickLinks.includes(href), `expected homepage quick link ${href}`);
  }
  assert.equal((quickLinks.match(/focus-visible:ring-2/g) || []).length, 4);
  assert.equal((quickLinks.match(/motion-safe:active:scale-95/g) || []).length, 4);
  assert.equal((quickLinks.match(/motion-reduce:transition-none/g) || []).length, 4);
  assert.equal((quickLinks.match(/aria-hidden="true" className=/g) || []).length, 4);
});
