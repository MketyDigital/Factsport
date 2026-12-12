// Canonical result sample, never provider aggregate totals or fuzzy team names.
import { sameTeamIdentity } from '../ingestion/factsport-team-identity.mjs';
export function buildVerifiedHeadToHead(rows, fixture) {
  const cutoff = Date.parse(fixture.match_date);
  const home = fixture.home_team, away = fixture.away_team;
  if (!Number.isFinite(cutoff) || !home || !away || sameTeamIdentity(home,away)) return null;
  const seen = new Set();
  const matches = [];
  let hw = 0, aw = 0, draws = 0;
  for (const row of [...rows].sort((a,b) => Date.parse(b.match_date)-Date.parse(a.match_date) || String(a.id).localeCompare(String(b.id)))) {
    if (matches.length >= 5) break;
    const date = Date.parse(row.match_date);
    const forward = sameTeamIdentity(row.home_team,home) && sameTeamIdentity(row.away_team,away);
    const reverse = sameTeamIdentity(row.home_team,away) && sameTeamIdentity(row.away_team,home);
    if ((!forward && !reverse) || !Number.isFinite(date) || date >= cutoff || row.id === fixture.id ||
        !['FT','FINISHED','AET'].includes(row.status) || !['espn','football-data'].includes(row.final_result_provider) ||
        !(Number.isFinite(Date.parse(row.final_result_verified_at)) ||
          (row.final_result_provider==='espn' && row.provider_evidence==='espn-explicit-completed-final' && typeof row.id==='string' && /^espn-\d{1,24}$/.test(row.id))) ||
        !Number.isSafeInteger(row.home_score) || row.home_score < 0 ||
        !Number.isSafeInteger(row.away_score) || row.away_score < 0 ||
        typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    const hs = row.home_score, as = row.away_score;
    if (hs === as) draws++;
    else if ((hs > as) === forward) hw++;
    else aw++;
    matches.push({ id: row.id, utcDate: new Date(date).toISOString(), status:'FINISHED', originalStatus:row.status,
      competition: row.league, provider:row.final_result_provider, evidence:row.provider_evidence==='espn-explicit-completed-final'?'provider-completed-final':'canonical-verified-result',
      homeTeam:{name:row.home_team,id:forward?'home':'away'}, awayTeam:{name:row.away_team,id:forward?'away':'home'},
      score:{fullTime:{home:hs,away:as}} });
  }
  if (!matches.length) return null;
  return {source:matches.some(m=>m.id.startsWith('espn-'))?'factsport-and-espn-verified-results':'factsport-verified-results', scope:'available recorded meetings across competitions; excludes shootouts and awarded matches',
    aggregates:{numberOfMatches:matches.length,homeTeam:{id:'home',wins:hw,draws,losses:aw},awayTeam:{id:'away',wins:aw,draws,losses:hw}},matches};
}
