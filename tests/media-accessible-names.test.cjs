const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('tournament card links derive their accessible names from all visible card content', () => {
  const tournaments = read('app/tournaments/page.tsx');

  assert.doesNotMatch(tournaments, /aria-label=\{`\$\{competition\.name\}:/);
  assert.match(tournaments, /\{current && \([\s\S]*?Table available[\s\S]*?\)\}/);
  assert.match(tournaments, /Explore <ArrowRight/);
});

test('Goal Rush toggle accessible name includes the visible Play or Pause action', () => {
  const ticker = read('app/components/GoalRushTicker.tsx');

  assert.match(ticker, /aria-label=\{isPaused \? 'Play Goal Rush scrolling' : 'Pause Goal Rush scrolling'\}/);
  assert.match(ticker, /\{isPaused \? 'Play' : 'Pause'\}/);
});
