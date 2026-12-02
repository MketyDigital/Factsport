const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const route = fs.readFileSync(path.join(__dirname, '..', 'app/feed.xml/route.ts'), 'utf8');

test('public RSS uses published V2 editorial data and fails closed outside development', () => {
  assert.match(route, /listPublicEditorialArticles\(\{ limit: 20, offset: 0 \}\)/);
  assert.match(route, /FACTSPORT_EDITORIAL_BACKEND === 'postgres'/);
  assert.match(route, /isCanonicalMediaHost\(requestHost\)/);
  assert.match(route, /environment !== 'staging'/);
  assert.match(route, /process\.env\.NODE_ENV !== 'development'/);
  assert.match(route, /status: 503/);
  assert.match(route, /Retry-After/);
  assert.doesNotMatch(route, /import \{ createClient \} from/);
  assert.match(route, /await import\('@supabase\/supabase-js'\)/);
  assert.match(route, /select\('slug, title, body, created_at'\)/);
  assert.doesNotMatch(route, /select\('\*'\)|<!\[CDATA\[/);
});

test('RSS escapes XML fields and omits articles without a valid publication date', () => {
  assert.match(route, /function escapeXml\(value: unknown\)/);
  assert.match(route, /&amp;/);
  assert.match(route, /&lt;/);
  assert.match(route, /&gt;/);
  assert.match(route, /&quot;/);
  assert.match(route, /&apos;/);
  assert.match(route, /Number\.isFinite\(timestamp\.getTime\(\)\)/);
  assert.match(route, /toPlainText\(article\.excerpt \|\| article\.body_markdown \|\| article\.body, 500\)/);
  assert.match(route, /application\/rss\+xml; charset=utf-8/);
});

test('protected staging exercises the RSS route with the PostgreSQL editorial backend', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/v2-app-staging.yml'), 'utf8');
  assert.match(workflow, /Protected public RSS feed did not return V2 editorial XML/);
  assert.match(workflow, /Factsport staging \/feed\.xml: PostgreSQL-backed RSS response passed/);
  assert.match(workflow, /application\/rss\\\+xml/);
  assert.match(workflow, /<rss version="2\.0">/);
});
