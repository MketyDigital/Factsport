/**
 * Isolated football-data.org v4 schedule normalizer.
 * Intentionally NEVER imports a live/in-play or finished score. ESPN owns live
 * arbitration, and score/point columns remain immutable to the writer role.
 */
export const FACTSPORT_COMPETITIONS = Object.freeze({
  PL: 'Premier League', PD: 'La Liga', BL1: 'Bundesliga',
  SA: 'Serie A', FL1: 'Ligue 1', CL: 'Champions League',
  EC: 'Euros', WC: 'World Cup', CLI: 'Copa America', AFCON: 'AFCON',
  PPL: 'Primeira Liga', DED: 'Eredivisie', ELC: 'Championship',
  BSA: 'Campeonato Brasileiro Série A',
});

// Exact football-data.org Free-tier coverage. Keep ESPN-only competitions in
// FACTSPORT_COMPETITIONS for normalization, but never request them from FD.
export const FACTSPORT_FD_FREE_COMPETITIONS = Object.freeze({
  CL: 'Champions League', PPL: 'Primeira Liga', PL: 'Premier League',
  DED: 'Eredivisie', BL1: 'Bundesliga', FL1: 'Ligue 1', SA: 'Serie A',
  PD: 'La Liga', ELC: 'Championship', BSA: 'Campeonato Brasileiro Série A',
  WC: 'World Cup', EC: 'Euros',
});
export const FACTSPORT_FD_SCHEDULE_CODES = Object.freeze(
  Object.keys(FACTSPORT_FD_FREE_COMPETITIONS)
);

const SCHEDULE_STATES = new Set([
  'SCHEDULED', 'TIMED', 'POSTPONED', 'SUSPENDED', 'CANCELLED',
]);
const MAX_DATE_DAYS = 35;

// Provider season uses its edition start year, not the fixture's calendar year.
export function footballDataSeason(season) {
  const valid=value=>{
    if(typeof value!=='string'||!/^(?:19|20|21)\d{2}-\d{2}-\d{2}$/.test(value))return false;
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===value;
  };
  if(!valid(season?.startDate)||!valid(season?.endDate)||season.endDate<season.startDate)return null;
  if(Date.parse(season.endDate)-Date.parse(season.startDate)>3*366*86400000)return null;
  return season.startDate.slice(0,4);
}

export function normalizeFactsportSchedule(raw, league, now = new Date()) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Object.values(FACTSPORT_COMPETITIONS).includes(league)) return null;
  if (raw.competition?.code!=null && FACTSPORT_COMPETITIONS[raw.competition.code]!==league) return null;
  if (!Number.isSafeInteger(raw.id) || raw.id <= 0) return null;
  if (!SCHEDULE_STATES.has(raw.status)) return null;
  if (typeof raw.utcDate !== 'string') return null;
  const date = new Date(raw.utcDate);
  if (!Number.isFinite(date.getTime())) return null;
  if (date.getTime() < now.getTime() - 86400000 ||
      date.getTime() > now.getTime() + MAX_DATE_DAYS * 86400000) return null;

  const home = raw.homeTeam?.shortName || raw.homeTeam?.name;
  const away = raw.awayTeam?.shortName || raw.awayTeam?.name;
  if (typeof home !== 'string' || typeof away !== 'string' ||
      !home.trim() || !away.trim() || home.length > 150 || away.length > 150 ||
      home === away) return null;
  const status = raw.status === 'TIMED' ? 'SCHEDULED' : raw.status;
  const logo = value => typeof value === 'string' &&
    value.startsWith('https://') && value.length <= 1000 ? value : null;
  const optional = value => typeof value === 'string' && value.length <= 300 ? value : null;
  return {
    api_id: String(raw.id), league, home_team: home.trim(),
    away_team: away.trim(), match_date: date.toISOString(),
    status, home_logo: logo(raw.homeTeam?.crest), away_logo: logo(raw.awayTeam?.crest),
    venue: optional(raw.venue), stage: optional(raw.stage),
    match_group: optional(raw.group),
    season: footballDataSeason(raw.season),
  };
}

export function factsportDateWindow(now = new Date(), days = 21) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DATE_DAYS) throw new Error('Bad window');
  const start = new Date(now.getTime() - 86400000);
  const end = new Date(now.getTime() + days * 86400000);
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: end.toISOString().slice(0, 10),
  };
}
