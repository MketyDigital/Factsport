const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const helperSource = read('lib/media/match-phase.ts');
const compiled = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helperExports = {};
vm.runInNewContext(compiled, { exports: helperExports, Date, Set, Number });

test('scheduled match status becomes unconfirmed only after the six-hour grace period', () => {
  const now = Date.parse('2026-12-02T12:00:00.000Z');
  const { isStaleScheduledMatch, SCHEDULED_MATCH_GRACE_MS } = helperExports;

  assert.equal(isStaleScheduledMatch('PRE_MATCH', '2026-11-06T15:00:00.000Z', now), true);
  assert.equal(isStaleScheduledMatch('SCHEDULED', new Date(now - SCHEDULED_MATCH_GRACE_MS), now), false);
  assert.equal(isStaleScheduledMatch('FINISHED', '2026-11-06T15:00:00.000Z', now), false);
  assert.equal(isStaleScheduledMatch('POSTPONED', '2026-11-06T15:00:00.000Z', now), false);
  assert.equal(isStaleScheduledMatch('PRE_MATCH', 'invalid-date', now), false);
  assert.equal(isStaleScheduledMatch('PRE_MATCH', null, now), false);
});

test('stale scheduled matches do not render as upcoming or unlock date-based player content', () => {
  const header = read('app/components/MatchHeaderClient.tsx');
  const page = read('app/match/[id]/page.tsx');

  assert.match(header, /isStaleScheduledMatch\(currentStatus, dbData\?\.match_date\)/);
  assert.match(header, /STATUS UNCONFIRMED/);
  assert.match(header, /MATCH STATUS<br \/>NEEDS CONFIRMATION/);
  assert.match(page, /!isStaleScheduled && \(isFinished \|\| isLive \|\|/);
  assert.match(page, /!isStaleScheduled && hasCompleteStartingLineups/);
  assert.match(page, /!isStaleScheduled && !!sanitizeUrl/);
});
