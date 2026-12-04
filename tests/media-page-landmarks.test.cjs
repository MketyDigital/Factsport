const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('Media homepage and match center provide primary headings', () => {
  const homepage = read('app/page.tsx');
  const matchHeader = read('app/components/MatchHeaderClient.tsx');

  assert.match(homepage, /<h1 className="sr-only">FactSport football news, live scores, fixtures and match analysis<\/h1>/);
  assert.match(matchHeader, /const matchHeading = `\$\{dbData\?\.home_team \|\| 'Home'\} vs \$\{dbData\?\.away_team \|\| 'Away'\} match center`/);
  assert.match(matchHeader, /<h1 className="sr-only">\{matchHeading\}<\/h1>/);
  assert.match(matchHeader, /if \(hasPremiumWidget\) return <>.*?<h1 className="sr-only">\{matchHeading\}<\/h1>/s);
});

test('staging visual audit fails when either primary Media route lacks an h1', () => {
  const audit = read('scripts/staging-media-visual-audit.cjs');
  assert.ok(audit.includes("if ((route === '/' || route.startsWith('/match/')) && !layout.heading)"));
  assert.match(audit, /has no primary page heading/);
});

test('staging visual audit executes real Match Stats and Starting XI keyboard paths', () => {
  const audit = read('scripts/staging-media-visual-audit.cjs');
  assert.match(audit, /getByRole\('tab', \{ name: \/Match Stats\/i \}\)/);
  assert.match(audit, /getByRole\('tab', \{ name: \/Starting XI\/i \}\)/);
  assert.match(audit, /\{ key: 'End', target: 'lineups' \}/);
  assert.match(audit, /\{ key: 'ArrowRight', target: 'stats' \}/);
  assert.match(audit, /\{ key: 'ArrowLeft', target: 'lineups' \}/);
  assert.match(audit, /\{ key: 'Home', target: 'stats' \}/);
});

test('staging visual audit executes Fixtures/Results keyboard paths on team browsing', () => {
  const audit = read('scripts/staging-media-visual-audit.cjs');
  assert.match(audit, /'\/matches\?team=Arsenal'/);
  assert.match(audit, /getByRole\('tablist', \{ name: \/Arsenal matches\/i \}\)[\s\S]*?waitFor\(\{ state: 'visible', timeout: 5000 \}\)/);
  assert.match(audit, /teamTablist\.getByRole\('tab', \{ name: \/Fixtures\/i \}\)/);
  assert.match(audit, /teamTablist\.getByRole\('tab', \{ name: \/Results\/i \}\)/);
  assert.match(audit, /\{ key: 'End', target: 'results' \}/);
  assert.match(audit, /\{ key: 'ArrowRight', target: 'fixtures' \}/);
  assert.match(audit, /\{ key: 'ArrowLeft', target: 'results' \}/);
  assert.match(audit, /\{ key: 'Home', target: 'fixtures' \}/);
});
