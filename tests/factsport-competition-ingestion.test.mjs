import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFootballDataScorers,
  normalizeFootballDataStandings,
  normalizeEspnStandings,
} from '../lib/ingestion/factsport-competition.mjs';

const standings = (code = 'PL', name = 'Premier League', rowCount = 20) => ({
  competition: { code, name },
  season: { startDate: '2026-08-01', endDate: '2027-05-30' },
  standings: [{
    type: 'TOTAL',
    group: null,
    table: Array.from({ length: rowCount }, (_, index) => ({
      position: index + 1,
      team: {
        id: index + 1,
        name: `Club ${index + 1}`,
        shortName: `C${index + 1}`,
        crest: 'https://unapproved.example/crest.png',
      },
      playedGames: 2,
      won: 1,
      draw: 1,
      lost: 0,
      points: 4,
      goalsFor: 3,
      goalsAgainst: 1,
      goalDifference: 2,
      form: 'W,D',
    })),
  }],
});

test('normalizes only complete football-data TOTAL standings without remote crests', () => {
  const normalized = normalizeFootballDataStandings(standings(), 'PL');
  assert.equal(normalized.leagueCode, 'PL');
  assert.equal(normalized.season, '2026');
  assert.equal(normalized.rows.length, 20);
  assert.equal(normalized.rows[0].match_group, '');
  assert.equal(normalized.rows[0].form, 'W,D');
  assert.equal(normalized.rows[0].team_crest, null);
  assert.equal(normalized.rows[0].source, 'football-data');
});

test('accepts complete current tables for the added Free-tier leagues', () => {
  const competitions = [
    ['PPL', 'Primeira Liga', 18], ['DED', 'Eredivisie', 18],
    ['ELC', 'Championship', 24], ['BSA', 'Campeonato Brasileiro Série A', 20],
  ];
  for (const [code, name, rows] of competitions) {
    const normalized = normalizeFootballDataStandings(standings(code, name, rows), code);
    assert.equal(normalized.rows.length, rows);
    assert.equal(normalized.leagueName, name);
  }
});

test('rejects incomplete, wrong-competition, duplicate-team, and malformed standings snapshots', () => {
  const incomplete = standings();
  incomplete.standings[0].table = incomplete.standings[0].table.slice(0, 17);
  assert.equal(normalizeFootballDataStandings(incomplete, 'PL'), null);
  assert.equal(normalizeFootballDataStandings(standings(), 'PD'), null);

  const duplicate = standings();
  duplicate.standings[0].table[1].team.id = duplicate.standings[0].table[0].team.id;
  assert.equal(normalizeFootballDataStandings(duplicate, 'PL'), null);

  const invalid = standings();
  invalid.standings[0].table[0].goalDifference = 90;
  assert.equal(normalizeFootballDataStandings(invalid, 'PL'), null);
});

test('normalizes complete ESPN standings as a namespaced no-crest fallback', () => {
  const payload = {
    season: { year: 2026 },
    standings: { entries: Array.from({ length: 20 }, (_, index) => ({
      team: { id: String(index + 1), displayName: `ESPN Club ${index + 1}`, shortDisplayName: `E${index + 1}`, logos: [{ href: 'https://unapproved.example/logo.png' }] },
      stats: [
        { name: 'rank', value: index + 1 }, { name: 'gamesPlayed', value: 2 },
        { name: 'wins', value: 1 }, { name: 'ties', value: 1 }, { name: 'losses', value: 0 },
        { name: 'pointsFor', value: 3 }, { name: 'pointsAgainst', value: 1 }, { name: 'points', value: 4 },
      ],
    })) },
  };
  const normalized = normalizeEspnStandings(payload, 'PL');
  assert.equal(normalized.season, '2026');
  assert.equal(normalized.rows.length, 20);
  assert.equal(normalized.rows[0].team_id, 'espn:1');
  assert.equal(normalized.rows[0].goal_difference, 2);
  assert.equal(normalized.rows[0].team_crest, null);
  assert.equal(normalized.rows[0].source, 'espn');

  const incomplete = structuredClone(payload);
  incomplete.standings.entries[0].stats = incomplete.standings.entries[0].stats.filter(stat => stat.name !== 'pointsFor');
  assert.equal(normalizeEspnStandings(incomplete, 'PL'), null);
  assert.equal(normalizeEspnStandings(payload, 'AFCON'), null);
});

test('normalizes scorer rows and preserves unknown assists/appearances/minutes as null', () => {
  const payload = {
    competition: { code: 'PL', name: 'Premier League' },
    season: { startDate: '2026-08-01' },
    scorers: [{
      player: { id: 501, name: 'Player One' },
      team: { id: 42, name: 'Club One', shortName: 'C1', crest: 'https://unapproved.example/crest.png' },
      goals: 8,
      assists: null,
    }],
  };
  const normalized = normalizeFootballDataScorers(payload, 'PL');
  assert.equal(normalized.season, '2026');
  assert.equal(normalized.rows.length, 1);
  assert.equal(normalized.rows[0].goals, 8);
  assert.equal(normalized.rows[0].assists, null);
  assert.equal(normalized.rows[0].appearances, null);
  assert.equal(normalized.rows[0].minutes_played, null);
  assert.equal(normalized.rows[0].team_crest, null);
});

test('accepts a valid empty scorer snapshot and rejects invalid or duplicate player rows', () => {
  const empty = {
    competition: { code: 'PL', name: 'Premier League' },
    season: { startDate: '2026-08-01' },
    scorers: [],
  };
  assert.deepEqual(normalizeFootballDataScorers(empty, 'PL').rows, []);

  const duplicate = { ...empty, scorers: [
    { player: { id: 1, name: 'One' }, team: { id: 1, name: 'Club' }, goals: 1, assists: 0 },
    { player: { id: 1, name: 'One' }, team: { id: 1, name: 'Club' }, goals: 2, assists: 0 },
  ] };
  assert.equal(normalizeFootballDataScorers(duplicate, 'PL'), null);
});

test('maps provider competition labels to Factsport display names by canonical code', () => {
  const spanish = standings();
  spanish.competition = { code: 'PD', name: 'Primera Division' };
  const normalized = normalizeFootballDataStandings(spanish, 'PD');
  assert.equal(normalized.leagueCode, 'PD');
  assert.equal(normalized.leagueName, 'La Liga');
});
