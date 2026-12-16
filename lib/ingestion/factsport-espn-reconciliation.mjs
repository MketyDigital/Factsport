/**
 * Conservative ESPN-to-fixture reconciliation primitives.
 *
 * This module only creates candidate links. It never writes espn_id, scores,
 * statuses, or settlement fields. Ambiguous or weak matches must be reviewed.
 */
const MAX_KICKOFF_DELTA_MS = 3 * 60 * 60 * 1000;
import {approvedCrestSource} from '../media/team-crest-source.mjs';
import { canonicalTeamName, sameTeamIdentity, teamReviewEvidence } from './factsport-team-identity.mjs';
const REVIEW_KICKOFF_DELTA_MS = 48 * 60 * 60 * 1000;
// Preserve the actual legacy ESPN cup/tournament coverage. These mappings are
// source identifiers only; imports still require safe fixture reconciliation.
export const FACTSPORT_ESPN_SOCCER_COMPETITIONS = Object.freeze({
  'Premier League': 'eng.1', 'La Liga': 'esp.1', 'Bundesliga': 'ger.1',
  'Serie A': 'ita.1', 'Ligue 1': 'fra.1', 'Champions League': 'uefa.champions',
  'Primeira Liga': 'por.1', 'Eredivisie': 'ned.1',
  'Championship': 'eng.2', 'Campeonato Brasileiro Série A': 'bra.1',
  'Europa League': 'uefa.europa', 'Europa Conference League': 'uefa.europa.conf',
  'FA Cup': 'eng.fa', 'Carabao Cup': 'eng.league_cup',
  'Copa del Rey': 'esp.copa_del_rey', 'Coppa Italia': 'ita.coppa_italia',
  'Coupe de France': 'fra.coupe_de_france', 'DFB-Pokal': 'ger.dfb_pokal',
  'Euros': 'uefa.euro', 'World Cup': 'fifa.world',
  'Copa America': 'conmebol.america', 'AFCON': 'caf.nations',
  'International Friendlies': 'fifa.friendly', 'UEFA Nations League': 'uefa.nations',
  'CONCACAF Nations League': 'concacaf.nations.league',
  'World Cup Qualifiers (CONMEBOL)': 'fifa.worldq.conmebol',
  'World Cup Qualifiers (UEFA)': 'fifa.worldq.uefa',
  'World Cup Qualifiers (AFC)': 'fifa.worldq.afc',
  'World Cup Qualifiers (CONCACAF)': 'fifa.worldq.concacaf',
  'AFCON Qualifiers': 'caf.nations_qual',
});

const LEGACY_ESPN_CUP_NAMES = Object.freeze([
  'Europa League', 'Europa Conference League', 'FA Cup', 'Carabao Cup',
  'Copa del Rey', 'Coppa Italia', 'Coupe de France', 'DFB-Pokal', 'Copa America',
  'AFCON', 'International Friendlies', 'UEFA Nations League', 'CONCACAF Nations League',
  'World Cup Qualifiers (CONMEBOL)', 'World Cup Qualifiers (UEFA)',
  'World Cup Qualifiers (AFC)', 'World Cup Qualifiers (CONCACAF)', 'AFCON Qualifiers',
]);

export const FACTSPORT_ESPN_CUP_COMPETITIONS = Object.freeze(
  Object.fromEntries(LEGACY_ESPN_CUP_NAMES.map(name => [name, FACTSPORT_ESPN_SOCCER_COMPETITIONS[name]])),
);

const cleanTeamName=canonicalTeamName;

function safeScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const score = Number(value);
  return Number.isSafeInteger(score) && score >= 0 && score <= 99 ? score : null;
}

export function normalizeEspnScoreboardEvent(event, league) {
  if (!event || typeof event !== 'object' || typeof league !== 'string' || !league.trim()) return null;
  const competition = event.competitions?.[0];
  const competitors = competition?.competitors;
  if (!Array.isArray(competitors)) return null;
  const home = competitors.find(item => item?.homeAway === 'home');
  const away = competitors.find(item => item?.homeAway === 'away');
  const homeName = home?.team?.displayName;
  const awayName = away?.team?.displayName;
  const kickoff = Date.parse(event.date || '');
  const espnId = typeof event.id === 'string' || typeof event.id === 'number'
    ? String(event.id) : '';
  const homeKey = cleanTeamName(homeName);
  const awayKey = cleanTeamName(awayName);
  if (!/^\d{1,24}$/.test(espnId) || !homeKey || !awayKey || homeKey === awayKey ||
      !Number.isFinite(kickoff)) return null;
  const eventStatus = event.status || competition?.status;
  const state = eventStatus?.type?.state;
  const displayClock = eventStatus?.displayClock || '';
  const typeName=String(eventStatus?.type?.name||'').toUpperCase();
  const completed=eventStatus?.type?.completed===true;
  const final=completed&&['STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_END_OF_EXTRATIME','STATUS_FINAL_PEN','STATUS_FINAL_PENALTIES'].includes(typeName);
  const status = state === 'in' ? (displayClock === 'HT' ? 'HT' : 'LIVE') :
    state === 'post' && final ? (/PEN/.test(typeName)?'PEN':/AET|EXTRATIME/.test(typeName)?'AET':'FT') :
    state === 'pre' && !/POSTPON|CANCEL|ABANDON|SUSPEND/.test(typeName) ? 'PRE_MATCH' : 'UNKNOWN';
  return {
    espn_id: espnId, league, home_team: String(homeName).trim(),
    away_team: String(awayName).trim(), home_key: homeKey, away_key: awayKey,
    kickoff_ms: kickoff, status,
    home_score: safeScore(home?.score), away_score: safeScore(away?.score),
    displayClock,
    home_logo: [home?.team?.logo,...(Array.isArray(home?.team?.logos)?home.team.logos.map(x=>x?.href):[])].map(approvedCrestSource).find(Boolean)||null,
    away_logo: [away?.team?.logo,...(Array.isArray(away?.team?.logos)?away.team.logos.map(x=>x?.href):[])].map(approvedCrestSource).find(Boolean)||null,
  };
}

/**
 * Exact normalized team names + same league + kickoff within three hours.
 * A candidate is emitted only when precisely one fixture qualifies.
 */
export function findUniqueEspnFixtureCandidate(event, fixtures, {allowLive=false}={}) {
  if (!event || !Array.isArray(fixtures)) return { outcome: 'invalid_input', candidate: null, candidateCount: 0 };
  const candidates = fixtures.filter(fixture => {
    if (!fixture || fixture.league !== event.league || fixture.espn_id ||
        fixture.source !== 'football-data' || fixture.points_distributed === true) return false;
    const allowedStatuses = new Set(['SCHEDULED', 'TBD', 'POSTPONED', 'SUSPENDED', 'PRE', 'PRE_MATCH', 'TIMED']);
    const live = new Set(['LIVE','HT','1H','2H','ET','P']);
    const liveLink = allowLive && live.has(fixture.status) && live.has(event.status) &&
      fixture.final_result_provider == null &&
      Number.isSafeInteger(fixture.home_score) && fixture.home_score >= 0 &&
      Number.isSafeInteger(fixture.away_score) && fixture.away_score >= 0 &&
      fixture.home_score===event.home_score && fixture.away_score===event.away_score;
    if (fixture.status && !allowedStatuses.has(fixture.status) && !liveLink) return false;
    const homeKey = cleanTeamName(fixture.home_team);
    const awayKey = cleanTeamName(fixture.away_team);
    const kickoff = Date.parse(fixture.match_date || '');
    return Boolean(homeKey && awayKey && homeKey!==awayKey) && sameTeamIdentity(fixture.home_team,event.home_team) && sameTeamIdentity(fixture.away_team,event.away_team) &&
      Number.isFinite(kickoff) && Math.abs(kickoff - event.kickoff_ms) <= (liveLink?15*60*1000:MAX_KICKOFF_DELTA_MS);
  });
  // Wider date drift and legacy fuzzy candidates remain visible for review;
  // they never silently become links or permit duplicate cup imports.
  const reviewCandidates=fixtures.flatMap(fixture=>{
    if(!fixture||fixture.league!==event.league||String(fixture.espn_id||'')===event.espn_id)return [];
    const delta=Math.abs(Date.parse(fixture.match_date||'')-event.kickoff_ms);
    if(!Number.isFinite(delta)||delta>REVIEW_KICKOFF_DELTA_MS)return [];
    const home=teamReviewEvidence(fixture.home_team,event.home_team),away=teamReviewEvidence(fixture.away_team,event.away_team);
    if(!home.strong||!away.strong)return [];
    if(candidates.includes(fixture))return [];
    return [{fixture,homeScore:home.score,awayScore:away.score,kickoffDeltaMinutes:Math.round(delta/60000),reason:home.exact&&away.exact?'date_or_existing_identity_conflict':'name_similarity'}];
  });
  if (candidates.length === 1 && !reviewCandidates.length) return { outcome: 'unique_candidate', candidate: candidates[0], candidateCount: 1 };
  return { outcome: candidates.length ? 'ambiguous' : 'no_match', candidate: null, candidateCount: candidates.length, ...(reviewCandidates.length?{reviewCandidates}:{}) };
}

// A stored ESPN link is not sufficient evidence by itself. Keep score updates
// blocked when the provider changes its event identity or scheduled fixture.
/** @param {any} fixture @param {any} event */
export function linkedEspnIdentityMatches(fixture,event){
  const time=Date.parse(fixture?.match_date||'');
  return Boolean(fixture&&event&&String(fixture.espn_id||'')===String(event.espn_id||'')&&
    fixture.league===event.league&&Number.isFinite(time)&&Number.isFinite(event.kickoff_ms)&&
    Math.abs(time-event.kickoff_ms)<=MAX_KICKOFF_DELTA_MS&&
    sameTeamIdentity(fixture.home_team,event.home_team)&&sameTeamIdentity(fixture.away_team,event.away_team));
}
