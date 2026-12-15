import {approvedCrestSource} from '../media/team-crest-source.mjs';
const COMPETITIONS = Object.freeze({
  PPL: 'Primeira Liga',
  PL: 'Premier League',
  DED: 'Eredivisie',
  ELC: 'Championship',
  PD: 'La Liga',
  BL1: 'Bundesliga',
  SA: 'Serie A',
  FL1: 'Ligue 1',
  BSA: 'Campeonato Brasileiro Série A',
  CL: 'Champions League',
});

const MIN_STANDINGS_ROWS = Object.freeze({
  PPL: 18, PL: 20, DED: 18, ELC: 24, PD: 20, BL1: 18,
  SA: 20, FL1: 18, BSA: 20, CL: 36,
});
const ESPN_COMPETITIONS = Object.freeze({
  PPL: 'por.1', PL: 'eng.1', DED: 'ned.1', ELC: 'eng.2',
  PD: 'esp.1', BL1: 'ger.1', SA: 'ita.1', FL1: 'fra.1',
  BSA: 'bra.1', CL: 'uefa.champions',
});

const isCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000;
const boundedText = (value, max) =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max
    ? value.trim()
    : null;
const parseSeason = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value.slice(0, 4);
};
const normalizeForm = value => {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || value.length > 20) return null;
  const results = value.split(',').map(item => item.trim().toUpperCase());
  return results.length <= 5 && results.every(item => ['W', 'D', 'L'].includes(item))
    ? results.join(',')
    : null;
};

export const FACTSPORT_COMPETITIONS = COMPETITIONS;

/**
 * Converts only official TOTAL standings into the V2 public read model.
 * Use approved provider crest URLs for the public team identity.
 */
export function normalizeFootballDataStandings(payload, code) {
  if (!Object.hasOwn(COMPETITIONS, code || '')) return null;
  if (!payload || payload.competition?.code !== code) return null;
  const season = parseSeason(payload.season?.startDate);
  const providerName = boundedText(payload.competition?.name, 100);
  const name = COMPETITIONS[code];
  if (!season || !providerName || !Array.isArray(payload.standings) ||
      payload.standings.length > 20) return null;

  const totals = payload.standings.filter(item => item && item.type === 'TOTAL');
  if (totals.length === 0 || totals.length > 12) return null;
  const rows = [];
  const keys = new Set();
  for (const standing of totals) {
    const group = standing.group == null ? '' : boundedText(standing.group, 80);
    if (group === null || !Array.isArray(standing.table) ||
        standing.table.length < 2 || standing.table.length > 100) return null;
    for (const item of standing.table) {
      const teamId = item?.team?.id;
      const teamName = boundedText(item?.team?.name, 150);
      const shortName = item?.team?.shortName == null ? null : boundedText(item.team.shortName, 100);
      const position = item?.position;
      const played = item?.playedGames;
      const won = item?.won;
      const draw = item?.draw;
      const lost = item?.lost;
      const goalsFor = item?.goalsFor;
      const goalsAgainst = item?.goalsAgainst;
      const goalDifference = item?.goalDifference;
      const points = item?.points;
      const form = normalizeForm(item?.form);
      if (!Number.isSafeInteger(teamId) || teamId <= 0 || !teamName ||
          (item?.team?.shortName != null && !shortName) ||
          !Number.isSafeInteger(position) || position <= 0 ||
          !isCount(played) || !isCount(won) || !isCount(draw) || !isCount(lost) ||
          !isCount(goalsFor) || !isCount(goalsAgainst) ||
          !Number.isSafeInteger(goalDifference) || Math.abs(goalDifference) > 1000000 ||
          !isCount(points) || form === null || won + draw + lost > played ||
          goalsFor - goalsAgainst !== goalDifference) return null;
      const key = group + '\u0000' + teamId;
      if (keys.has(key)) return null;
      keys.add(key);
      rows.push({
        league_code: code,
        league_name: name,
        season,
        match_group: group,
        team_id: String(teamId),
        team_name: teamName,
        team_short_name: shortName,
        team_crest: approvedCrestSource(item?.team?.crest),
        position,
        played_games: played,
        won,
        draw,
        lost,
        goals_for: goalsFor,
        goals_against: goalsAgainst,
        goal_difference: goalDifference,
        points,
        form,
        source: 'football-data',
      });
    }
  }
  return rows.length >= MIN_STANDINGS_ROWS[code]
    ? { leagueCode: code, leagueName: name, season, rows }
    : null;
}

/**
 * Validates ESPN standings as a fallback only. ESPN team IDs are namespaced so
 * a fallback table cannot collide with Football-data IDs for the same season.
 */
export function normalizeEspnStandings(payload, code) {
  if (!Object.hasOwn(ESPN_COMPETITIONS, code || '') || !payload || typeof payload !== 'object') return null;
  const seasonInfo = payload.season || {};
  const seasonStart = parseSeason(seasonInfo.startDate);
  const seasonYear = Number.isSafeInteger(seasonInfo.year) ? String(seasonInfo.year) :
    (typeof seasonInfo.year === 'string' && /^\d{4}$/.test(seasonInfo.year) ? seasonInfo.year : null);
  const season = seasonStart || seasonYear;
  if (!season) return null;

  const sections = Array.isArray(payload.children) && payload.children.length > 0
    ? payload.children.map(child => ({
      group: child?.name || child?.abbreviation || null,
      entries: child?.standings?.entries,
    }))
    : [{ group: null, entries: payload.standings?.entries }];
  if (sections.length > 20) return null;

  const readStat = (entry, names) => {
    const stat = entry?.stats?.find(item => names.includes(item?.name) || names.includes(item?.abbreviation));
    if (!stat) return null;
    const raw = stat.value ?? stat.displayValue;
    if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : null;
    if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) return Number(raw);
    return null;
  };

  const rows = [];
  const keys = new Set();
  for (const section of sections) {
    const group = section.group == null ? '' : boundedText(String(section.group), 80);
    const entries = section.entries;
    if (group === null || !Array.isArray(entries) || entries.length < 2 || entries.length > 100) return null;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const teamIdValue = entry?.team?.id;
      const teamId = (typeof teamIdValue === 'string' || typeof teamIdValue === 'number')
        ? boundedText(String(teamIdValue), 60) : null;
      const teamName = boundedText(entry?.team?.displayName || entry?.team?.name, 150);
      const shortName = boundedText(entry?.team?.shortDisplayName || entry?.team?.abbreviation || entry?.team?.name, 100);
      const played = readStat(entry, ['gamesPlayed', 'playedGames', 'GP']);
      const won = readStat(entry, ['wins', 'W']);
      const draw = readStat(entry, ['ties', 'draws', 'D']);
      const lost = readStat(entry, ['losses', 'L']);
      const goalsFor = readStat(entry, ['goalsFor', 'pointsFor', 'GF']);
      const goalsAgainst = readStat(entry, ['goalsAgainst', 'pointsAgainst', 'GA']);
      const explicitDifference = readStat(entry, ['goalDifference', 'pointDifferential', 'GD']);
      const points = readStat(entry, ['points', 'P']);
      const position = readStat(entry, ['rank', 'position']) ?? index + 1;
      const difference = explicitDifference ?? (goalsFor !== null && goalsAgainst !== null ? goalsFor - goalsAgainst : null);
      if (!teamId || !teamName || !shortName ||
          !isCount(played) || !isCount(won) || !isCount(draw) || !isCount(lost) ||
          !isCount(goalsFor) || !isCount(goalsAgainst) || !Number.isSafeInteger(difference) ||
          !isCount(points) || !Number.isSafeInteger(position) || position <= 0 ||
          won + draw + lost > played || goalsFor - goalsAgainst !== difference) return null;
      const key = group + '\u0000' + teamId;
      if (keys.has(key)) return null;
      keys.add(key);
      rows.push({
        league_code: code,
        league_name: COMPETITIONS[code],
        season,
        match_group: group,
        team_id: 'espn:' + teamId,
        team_name: teamName,
        team_short_name: shortName,
        team_crest: approvedCrestSource(entry?.team?.logos?.[0]?.href || entry?.team?.logo),
        position,
        played_games: played,
        won,
        draw,
        lost,
        goals_for: goalsFor,
        goals_against: goalsAgainst,
        goal_difference: difference,
        points,
        form: '',
        source: 'espn',
      });
    }
  }
  return rows.length >= MIN_STANDINGS_ROWS[code]
    ? { leagueCode: code, leagueName: COMPETITIONS[code], season, rows, source: 'espn' }
    : null;
}

/**
 * Converts football-data.org scorer rows into the V2 current-season read model.
 * Unprovided appearances/minutes remain null; no remote crest is persisted.
 */
export function normalizeFootballDataScorers(payload, code) {
  if (!Object.hasOwn(COMPETITIONS, code || '')) return null;
  if (!payload || payload.competition?.code !== code) return null;
  const season = parseSeason(payload.season?.startDate);
  const providerName = boundedText(payload.competition?.name, 100);
  const name = COMPETITIONS[code];
  if (!season || !providerName || !Array.isArray(payload.scorers) ||
      payload.scorers.length > 100) return null;

  const rows = [];
  const players = new Set();
  for (const item of payload.scorers) {
    const playerId = item?.player?.id;
    const playerName = boundedText(item?.player?.name, 150);
    const teamId = item?.team?.id;
    const teamName = boundedText(item?.team?.name, 150);
    const teamShortName = item?.team?.shortName == null ? null : boundedText(item.team.shortName, 100);
    if (!Number.isSafeInteger(playerId) || playerId <= 0 || !playerName ||
        !Number.isSafeInteger(teamId) || teamId <= 0 || !teamName ||
        (item?.team?.shortName != null && !teamShortName) ||
        !isCount(item?.goals) ||
        (item?.assists != null && !isCount(item.assists))) return null;
    const id = String(playerId);
    if (players.has(id)) return null;
    players.add(id);
    rows.push({
      league_code: code,
      league_name: name,
      season,
      player_id: id,
      player_name: playerName,
      team_id: String(teamId),
      team_name: teamName,
      team_short_name: teamShortName,
      team_crest: null,
      goals: item.goals,
      assists: item.assists == null ? null : item.assists,
      appearances: null,
      minutes_played: null,
      source: 'football-data',
    });
  }
  return { leagueCode: code, leagueName: name, season, rows };
}
