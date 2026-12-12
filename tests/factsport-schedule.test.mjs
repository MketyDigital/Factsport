import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFactsportSchedule, factsportDateWindow,
  FACTSPORT_FD_SCHEDULE_CODES } from '../lib/ingestion/factsport-schedule.mjs';

const now = new Date('2026-11-03T00:00:00Z');
const base = {
  id: 123456, utcDate: '2026-11-07T15:00:00Z', status: 'TIMED',
  homeTeam: { shortName: 'Home', crest: 'https://crests.football-data.org/home.svg' },
  awayTeam: { name: 'Away', crest: 'https://crests.football-data.org/away.svg' },
  stage: 'REGULAR_SEASON',
};
test('normalize scheduled PL fixture, without scores or ESPN IDs', () => {
  const x = normalizeFactsportSchedule(base, 'Premier League', now);
  assert.equal(x.api_id, '123456');
  assert.equal(x.status, 'SCHEDULED');
  assert.equal(x.home_team, 'Home');
  assert.equal(x.away_team, 'Away');
  assert.equal('home_score' in x, false);
  assert.equal('espn_id' in x, false);
});
test('never import live or finished statuses', () => {
  for (const status of ['IN_PLAY', 'PAUSED', 'FINISHED', 'AWARDED', 'LIVE', 'FT']) {
    assert.equal(normalizeFactsportSchedule({ ...base, status }, 'Premier League', now), null);
  }
});
test('rejects unknown league, invalid date and missing team', () => {
  assert.equal(normalizeFactsportSchedule(base, 'Unknown', now), null);
  assert.equal(normalizeFactsportSchedule({ ...base, utcDate:'bad' }, 'Premier League', now), null);
  assert.equal(normalizeFactsportSchedule({ ...base, homeTeam: null }, 'Premier League', now), null);
});
test('date window is bounded and chronological', () => {
  assert.deepEqual(factsportDateWindow(now, 21),
    { dateFrom: '2026-11-02', dateTo: '2026-11-24' });
  assert.throws(() => factsportDateWindow(now, 366));
});
test('validates logo urls and preserves postponed schedule status', () => {
  const x = normalizeFactsportSchedule({
    ...base, status: 'POSTPONED',
    homeTeam: { shortName: 'Home', crest: 'javascript:bad' },
  }, 'Premier League', now);
  assert.equal(x.status, 'POSTPONED');
  assert.equal(x.home_logo, null);
});
test('accepts the legacy international competitions in the bounded schedule feed', () => {
  for (const league of [
    'Euros', 'World Cup', 'Copa America', 'AFCON', 'Primeira Liga',
    'Eredivisie', 'Championship', 'Campeonato Brasileiro Série A',
  ]) {
    const normalized = normalizeFactsportSchedule(base, league, now);
    assert.equal(normalized.league, league);
    assert.equal('home_score' in normalized, false);
  }
});
test('requests only the exact 12 football-data Free-tier competitions', () => {
  assert.deepEqual(FACTSPORT_FD_SCHEDULE_CODES, [
    'CL', 'PPL', 'PL', 'DED', 'BL1', 'FL1', 'SA', 'PD', 'ELC', 'BSA', 'WC', 'EC',
  ]);
  assert.equal(FACTSPORT_FD_SCHEDULE_CODES.includes('AFCON'), false);
  assert.equal(FACTSPORT_FD_SCHEDULE_CODES.includes('CLI'), false);
  assert.equal(normalizeFactsportSchedule(base, 'AFCON', now).league, 'AFCON');
  assert.equal(normalizeFactsportSchedule(base, 'Copa America', now).league, 'Copa America');
});

test('uses provider season start year across calendar years and rejects invalid edition dates',()=>{
 const season={startDate:'2026-08-15',endDate:'2027-05-31'};
 assert.equal(normalizeFactsportSchedule({...base,season},'Premier League',now).season,'2026');
 for(const invalid of [null,{startDate:'2026-02-30',endDate:'2027-05-31'},{startDate:'2027-08-01',endDate:'2026-05-31'},{startDate:'2020-01-01',endDate:'2027-01-01'}])assert.equal(normalizeFactsportSchedule({...base,season:invalid},'Premier League',now).season,null);
 assert.equal(normalizeFactsportSchedule({...base,competition:{code:'BL1'}},'Premier League',now),null);
});
