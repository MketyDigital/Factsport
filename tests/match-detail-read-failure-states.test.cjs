const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('match metadata survives a match lookup outage and does not index the unavailable page', () => {
  const page = read('app/match/[id]/page.tsx');
  assert.match(page, /Promise\.allSettled\(\[getMatchData\(resolvedParams\.id\), getMatchPlayback\(resolvedParams\.id\)\]\)/);
  assert.match(page, /matchResult\.status === 'rejected'/);
  assert.match(page, /Match details temporarily unavailable \| FactSport/);
  assert.match(page, /robots: \{ index: false, follow: false \}/);
});

test('match detail renders a temporary outage state but preserves 404 for a confirmed missing match', () => {
  const page = read('app/match/[id]/page.tsx');
  assert.match(page, /Promise\.allSettled\(\[\s*getMatchData\(resolvedParams\.id\),\s*getMatchPlayback\(resolvedParams\.id\),\s*\]\)/);
  assert.match(page, /if \(matchResult\.status === 'rejected'\) \{\s*return <MatchTemporarilyUnavailable \/>;\s*\}/);
  assert.match(page, /if \(!dbData\) return notFound\(\);/);
  assert.match(page, /MatchTemporarilyUnavailable/);
});

test('optional match playback, form, ticker and announcement reads cannot take down match details', () => {
  const page = read('app/match/[id]/page.tsx');
  assert.match(page, /const playback = playbackResult\.status === 'fulfilled' \? playbackResult\.value : null/);
  assert.match(page, /let matchSupplementUnavailable = playbackResult\.status === 'rejected'/);
  assert.match(page, /Promise\.allSettled\(\[\s*getPostgresTeamForm\(dbData\.home_team\),\s*getPostgresTeamForm\(dbData\.away_team\),\s*\]\)/);
  assert.match(page, /Some live media or supporting match details are temporarily unavailable/);
  assert.match(page, /const rows = await listPostgresMatchesWindow\(\{ from: windowStart, to: windowEnd \}\)/);
  assert.match(page, /tickerMatches = rows\.slice[\s\S]{0,700}catch \{\s*matchSupplementUnavailable = true;/);
  assert.match(page, /getPublicHomepageSettings\(\)\) \|\| \{\};[\s\S]{0,180}catch \{/);
});

test('match detail falls back to canonical data if ESPN enrichment unexpectedly throws', () => {
  const page = read('app/match/[id]/page.tsx');
  assert.match(page, /rawData = await getExternalData\(clientMatchData\);[\s\S]{0,180}getExternalData\(\{ \.\.\.clientMatchData, espn_id: null \}\)/);
});

test('invalid match timestamps do not crash structured-data rendering', () => {
  const page = read('app/match/[id]/page.tsx');
  assert.match(page, /const matchStartDate = Number\.isFinite\(matchStartMs\) \? new Date\(matchStartMs\)\.toISOString\(\) : null/);
  assert.match(page, /matchStartDate \? \{ startDate: matchStartDate \} : \{\}/);
});

test('standalone player embed distinguishes lookup outages from missing matches and isolates side reads', () => {
  const page = read('app/embed/[id]/page.tsx');
  assert.match(page, /Match player temporarily unavailable \| FactSport/);
  assert.match(page, /return <MatchTemporarilyUnavailable/);
  assert.match(page, /if \(!match\) return notFound\(\);/);
  assert.match(page, /Promise\.allSettled\(\[\s*getPlaybackProjection\(resolved\.id\),\s*getAnnouncement\(\),\s*\]\)/);
});

test('shared match outage state provides an accessible retry message and route back to fixtures', () => {
  const component = read('app/components/MatchTemporarilyUnavailable.tsx');
  assert.match(component, /<section role="status"/);
  assert.match(component, /Refresh the page to try again/);
  assert.match(component, /href="\/matches"/);
  assert.match(component, /Browse fixtures and results/);
});
