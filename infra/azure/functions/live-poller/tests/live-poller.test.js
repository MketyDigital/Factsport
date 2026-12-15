import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISPATCH_HEARTBEAT_MS,
  ROOM_POLL_INTERVAL_SECONDS,
  isAuthorized,
  isTerminalSummary,
  summarySignature,
} from '../src/live-poller.js';

function summary({ clock = "37'", score = '1', state = 'in', description = 'In Progress' } = {}) {
  return {
    header: {
      competitions: [{
        id: 'fixture-1',
        competitors: [
          { homeAway: 'home', score, team: { id: 'home' }, linescores: [{ value: 1 }] },
          { homeAway: 'away', score: '0', team: { id: 'away' }, linescores: [{ value: 0 }] },
        ],
        status: { type: { state, description, detail: description, period: 1 }, displayClock: clock },
      }],
      series: null,
    },
    boxscore: { players: [] },
    commentary: [],
    gameInfo: { venue: { id: 'ground-1' } },
    predictor: null,
  };
}

test('ESPN poll signature broadcasts minute changes but suppresses second-only movement', () => {
  assert.notEqual(summarySignature(summary(), 'fixture-1'), summarySignature(summary({ clock: "38'" }), 'fixture-1'));
  assert.equal(summarySignature(summary({clock:'37:01'}),'fixture-1'),summarySignature(summary({clock:'37:25'}),'fixture-1'));
  assert.notEqual(summarySignature(summary(), 'fixture-1'), summarySignature(summary({ score: '2' }), 'fixture-1'));
  assert.notEqual(summarySignature(summary(), 'fixture-1'), summarySignature(summary({ description: 'Halftime' }), 'fixture-1'));
});

test('irrelevant ESPN metadata changes do not add Cloudflare room requests', () => {
  const original = summary();
  const changedMetadata = summary();
  changedMetadata.predictor = { homeTeam: { gameProjection: 61 }, awayTeam: { gameProjection: 39 } };
  changedMetadata.gameInfo.venue.displayAddress = 'Provider metadata changed';
  assert.equal(summarySignature(original, 'fixture-1'), summarySignature(changedMetadata, 'fixture-1'));
});

test('terminal full-time states stop the active room polling chain', () => {
  assert.equal(isTerminalSummary(summary({ state: 'post', description: 'Final' })), true);
  assert.equal(isTerminalSummary(summary({ state: 'in', description: 'In Progress' })), false);
});

test('poll cadence keeps provider reads in Azure and liveness posts room-level', () => {
  assert.equal(ROOM_POLL_INTERVAL_SECONDS, 3);
  assert.equal(DISPATCH_HEARTBEAT_MS, 60_000);
});

test('the Function endpoint rejects missing and incorrect bearer credentials', () => {
  const previous = process.env.FACTSPORT_LIVE_SYNC_TOKEN;
  process.env.FACTSPORT_LIVE_SYNC_TOKEN = 'a'.repeat(64);
  try {
    assert.equal(isAuthorized(new Request('https://function.test', { headers: { Authorization: `Bearer ${'a'.repeat(64)}` } })), true);
    assert.equal(isAuthorized(new Request('https://function.test', { headers: { Authorization: `Bearer ${'b'.repeat(64)}` } })), false);
    assert.equal(isAuthorized(new Request('https://function.test')), false);
  } finally {
    if (previous === undefined) delete process.env.FACTSPORT_LIVE_SYNC_TOKEN;
    else process.env.FACTSPORT_LIVE_SYNC_TOKEN = previous;
  }
});
