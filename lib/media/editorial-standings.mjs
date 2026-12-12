import { sameTeamIdentity } from '../ingestion/factsport-team-identity.mjs';
// Infer a season only for known annual or autumn-to-spring competitions.
// Do not guess tournament cycles, stage/group identity or a historical table.
const CROSS_YEAR = new Set(['Premier League','Primeira Liga','Eredivisie','La Liga','Bundesliga','Serie A','Ligue 1','Championship','Champions League','Europa League','Europa Conference League']);
/** @param {unknown} stored @param {string} league @param {string} kickoff */
export function editorialSeason(stored,league,kickoff) {
  if (typeof stored==='string' && /^\d{4}$/.test(stored)) return stored;
  if (typeof stored==='number' && Number.isInteger(stored) && stored>=1900 && stored<=2200) return String(stored);
  if(typeof stored==='string') {
    const range=/^(\d{4})[-/](\d{2}|\d{4})$/.exec(stored);
    if(range && (range[2]===String(Number(range[1])+1) || range[2]===String(Number(range[1])+1).slice(-2))) return range[1];
    if(stored.trim()) return null;
  }
  const date=new Date(kickoff);
  if(!Number.isFinite(date.valueOf()))return null;
  if(league==='Campeonato Brasileiro Série A')return String(date.getUTCFullYear());
  if(CROSS_YEAR.has(league))return String(date.getUTCFullYear()-(date.getUTCMonth()<6?1:0));
  return null;
}
/** @param {any[]} standings @param {string} name */
export function exactEditorialStanding(standings,name) {
  const rows=standings.filter(s=>sameTeamIdentity(s.team_name,name) || sameTeamIdentity(s.team_short_name,name));
  return rows.length===1?rows[0]:null;
}
