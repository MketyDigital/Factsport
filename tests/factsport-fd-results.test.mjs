import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFootballDataResult, planFootballDataResult, isConfirmedFootballDataFinal, RESULT_COMPETITIONS, footballDataResultWindow } from '../lib/ingestion/factsport-fd-results.mjs';

const now = Date.parse('2026-12-06T12:00:00.000Z');
const live = {
  id: 8123,
  status: 'IN_PLAY',
  lastUpdated: '2026-12-06T11:59:40.000Z',
  competition: { code: 'PL' },
  score: { fullTime: { home: 1, away: 0 } },
};
const row = {
  api_id: '8123', source: 'football-data', espn_id: null,
  status: 'SCHEDULED', home_score: null, away_score: null,
  points_distributed: false, match_date: '2026-12-06T10:00:00.000Z',
};

test('normalizes only supported football-data live and final states with complete scores', () => {
  assert.deepEqual(normalizeFootballDataResult(live), {
    apiId: '8123', competitionCode: 'PL', providerStatus: 'IN_PLAY', status: 'LIVE',
    homeScore: 1, awayScore: 0, observedAtMs: Date.parse(live.lastUpdated),
    final: false,
  });
  assert.equal(normalizeFootballDataResult({ ...live, status: 'SCHEDULED' }), null);
  assert.equal(normalizeFootballDataResult({ ...live, score: { fullTime: { home: null, away: 0 } } }), null);
  assert.equal(normalizeFootballDataResult({ ...live, competition: { code: 'AFCON' } }), null);
  assert.equal(normalizeFootballDataResult({ ...live, competition: { code: 'CLI' } }), null);
  assert.ok(RESULT_COMPETITIONS.has('BSA'));
  assert.ok(RESULT_COMPETITIONS.has('PPL'));
  assert.equal(RESULT_COMPETITIONS.size, 12);
});

test('applies a fresh football-data live update to an unmatched canonical fixture', () => {
  const update = normalizeFootballDataResult(live);
  assert.deepEqual(planFootballDataResult(row, update, now), { action: 'apply', reason: 'football-data-unmatched-live-fallback' });
});

test('does not let football-data replace live scores on an ESPN-linked fixture', () => {
  const update = normalizeFootballDataResult(live);
  assert.deepEqual(planFootballDataResult({ ...row, espn_id: 'espn-55', status: 'LIVE' }, update, now),
    { action: 'ignore', reason: 'espn-live-authority' });
});

test('rejects stale, undated, mismatched, settled, and regressing live results', () => {
  const update = normalizeFootballDataResult(live);
  assert.equal(planFootballDataResult(row, { ...update, observedAtMs: now - 16 * 60_000 }, now).reason,
    'stale-or-undated-live-snapshot');
  assert.equal(planFootballDataResult(row, { ...update, observedAtMs: null }, now).reason,
    'stale-or-undated-live-snapshot');
  assert.equal(planFootballDataResult({ ...row, api_id: 'wrong' }, update, now).reason,
    'canonical-source-or-id-mismatch');
  assert.equal(planFootballDataResult({ ...row, points_distributed: true }, update, now).reason,
    'settled-match-immutable');
  assert.equal(planFootballDataResult({ ...row, status: 'LIVE', home_score: 2, away_score: 0 }, update, now).reason,
    'possible-score-regression');
});

test('Football-data cannot change linked live or finished fixtures unless an ESPN final conflict is verified', () => {
  const final = normalizeFootballDataResult({ ...live, status: 'FINISHED' });
  const linked = { ...row, espn_id: 'espn-55', status: 'FT', final_result_provider: 'espn' };
  assert.equal(planFootballDataResult({ ...linked, status: 'LIVE' }, final, now).reason,
    'espn-final-not-confirmed');
  assert.equal(planFootballDataResult({ ...linked, home_score: 0, away_score: 0 }, final, now).reason,
    'final-awaiting-confirmation');
  assert.deepEqual(planFootballDataResult({ ...linked, home_score: 0, away_score: 0 }, final, now,
    { finalConfirmed: true }),
    { action: 'apply', reason: 'verified-final-score-correction', scoresOnly: true });
  assert.equal(planFootballDataResult({ ...linked, home_score: 1, away_score: 0 }, final, now,
    { finalConfirmed: true }).reason,
    'final-already-verified');
});

test('requires two stable complete Football-data full-time observations before enforcement', () => {
  const final = normalizeFootballDataResult({ ...live, status: 'FINISHED' });
  const match = { ...row, match_date: '2026-12-06T10:00:00.000Z' };
  const candidate = {
    provider_status: 'FINISHED', home_score: 1, away_score: 0,
    observation_count: 2, first_observed_at: '2026-12-06T11:54:00.000Z',
  };
  assert.equal(isConfirmedFootballDataFinal(match, final, candidate, now), true);
  assert.equal(isConfirmedFootballDataFinal(match, final, { ...candidate, observation_count: 1 }, now), false);
  assert.equal(isConfirmedFootballDataFinal(match, { ...final, awayScore: 2 }, candidate, now), false);
  assert.equal(isConfirmedFootballDataFinal(match, { ...final, observedAtMs: now + 120_000 }, candidate, now), false);
  assert.equal(isConfirmedFootballDataFinal(match, { ...final, observedAtMs: Date.parse(match.match_date) - 10 * 60_000 }, candidate, now), false);
});


test('provider result windows cover the full 45-day backlog within ten days per request', () => {
  const base = Date.parse('2026-12-11T12:00:00Z');
  const covered = new Set();
  let historical = 0, recent = 0;
  for (let i = 0; i < 18; i++) {
    const date = new Date(base + i * 300_000);
    const window = footballDataResultWindow(date);
    const from = Date.parse(window.dateFrom), to = Date.parse(window.dateTo);
    assert.ok(to > from && to - from <= 10 * 86400000);
    if (window.historical) historical++; else recent++;
    for (let day = from; day < to; day += 86400000) covered.add(day);
  }
  assert.equal(historical, 6);
  assert.equal(recent, 12);
  const midnight = Date.parse('2026-12-11T00:00:00Z');
  for (let offset = -45; offset <= 0; offset++) assert.ok(covered.has(midnight + offset * 86400000));
  assert.deepEqual(footballDataResultWindow(new Date(base), true),
    {dateFrom:'2026-12-04',dateTo:'2026-12-12',historical:false});
});
