const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('news listing distinguishes a failed editorial read from an empty published category', () => {
  const page = read('app/news/page.tsx');
  assert.match(page, /let editorialDataUnavailable = false/);
  assert.match(page, /catch \{\s*editorialDataUnavailable = true;/);
  assert.match(page, /editorialDataUnavailable \? 'News is temporarily unavailable' : 'No stories found'/);
  assert.match(page, /editorialDataUnavailable \? 'Refresh the page to try again\.'/);
});

test('highlights page isolates PostgreSQL read failures and preserves a real empty state', () => {
  const page = read('app/highlights/page.tsx');
  assert.match(page, /let highlightsDataUnavailable = false/);
  assert.match(page, /try \{\s*const \[leagues, count\] = await Promise\.all/);
  assert.match(page, /catch \{\s*highlightsDataUnavailable = true;/);
  assert.match(page, /highlightsDataUnavailable \? 'Highlights are temporarily unavailable' : 'No Highlights Available'/);
  assert.match(page, /There are currently no match highlights to display/);
});

test('news search does not report zero results when its public read fails', () => {
  const page = read('app/search/page.tsx');
  assert.match(page, /let searchDataUnavailable = false/);
  assert.match(page, /try \{\s*rows = await searchPublicEditorialArticles/);
  assert.match(page, /catch \{\s*rows = \[\];\s*searchDataUnavailable = true;/);
  assert.match(page, /searchDataUnavailable \? 'Search is temporarily unavailable\.'/);
  assert.match(page, /searchDataUnavailable \? 'Search could not be completed' : 'No published stories found'/);
});

test('matches page distinguishes an unavailable query from no fixtures or results', () => {
  const page = read('app/matches/page.tsx');
  const client = read('app/components/MatchesClientView.tsx');
  assert.match(page, /catch \{\s*matchesDataUnavailable = true;/);
  assert.match(page, /matchesDataUnavailable=\{matchesDataUnavailable\}/);
  assert.match(client, /matchesDataUnavailable \? 'Match data could not be loaded\.'/);
  assert.match(client, /Fixture and result data could not be loaded/);
  assert.match(client, /No Matches on this Date/);
});

test('live coverage and studio reads fail independently', () => {
  const page = read('app/live/page.tsx');
  assert.match(page, /Promise\.allSettled\(\[/);
  assert.match(page, /let liveDataUnavailable = false/);
  assert.match(page, /let studioDataUnavailable = false/);
  assert.match(page, /Live match coverage could not be loaded right now/);
  assert.match(page, /Goal Rush Studio details are temporarily unavailable/);
});

test('competition pages retain their shell and label failed data reads', () => {
  const directory = read('app/tournaments/page.tsx');
  const detail = read('app/tournaments/[league]/page.tsx');
  assert.match(directory, /catch \{\s*competitionDataUnavailable = true;/);
  assert.match(directory, /Current competition details are temporarily unavailable/);
  assert.match(detail, /catch \{\s*matchesDataUnavailable = true;/);
  assert.match(detail, /matchesDataUnavailable \? 'Data unavailable'/);
  assert.match(detail, /Fixture data could not be loaded right now/);
  assert.match(detail, /No fixtures are available for this competition yet/);
});

test('article read failures are not treated as unpublished articles or allowed to break recommendations', () => {
  const page = read('app/news/[slug]/page.tsx');
  assert.match(page, /catch \{\s*return \(\s*<main role="status"/);
  assert.match(page, /This story is temporarily unavailable/);
  assert.match(page, /catch \{\s*matches = \[\];/);
  assert.match(page, /Article Not Found \| FactSport/);
});

test('standings already separates missing current data from a failed read', () => {
  const page = read('app/standings/page.tsx');
  assert.match(page, /No league table has been published for this competition yet\./);
  assert.match(page, /Standings are temporarily unavailable\./);
});
