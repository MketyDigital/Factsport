// Daily editorial coverage is deterministic, independent of model output.
const DAY_MS = 86400000;
const WAT_MS = 3600000;
const FINAL = new Set(['FT','FINISHED','AET','PEN','AWARDED']);
const SCHEDULED = new Set(['SCHEDULED','TIMED','NS','PRE_MATCH']);
// Editorial scope is deliberately independent of the live scores catalogue.
export const EDITORIAL_COMPETITIONS = ["Premier League","Primeira Liga","Eredivisie","La Liga","Bundesliga","Serie A","Ligue 1","Campeonato Brasileiro Série A","Champions League","World Cup","Euros","Copa America","AFCON","Europa League","Europa Conference League","FA Cup","Carabao Cup","Copa del Rey","Coppa Italia","Coupe de France","DFB-Pokal","International Friendlies","UEFA Nations League","CONCACAF Nations League","World Cup Qualifiers (CONMEBOL)","World Cup Qualifiers (UEFA)","World Cup Qualifiers (AFC)","World Cup Qualifiers (CONCACAF)","AFCON Qualifiers"];
const EDITORIAL_SET = new Set(EDITORIAL_COMPETITIONS);
/** @param {string} league */
export function isEditorialCompetition(league) { return EDITORIAL_SET.has(league); }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** @param {'editorial-preview'|'results-roundup'} task @param {Date} [now] */
export function editorialDay(task, now = new Date()) {
  const local = new Date(now.valueOf()+WAT_MS);
  // Early morning roundup reviews the previous matchday. No change to UTC sports jobs.
  if (task === 'results-roundup' && local.getUTCHours() < 12) local.setTime(local.valueOf()-DAY_MS);
  return local.toISOString().slice(0,10);
}

/** @param {string} day */
export function editorialDayWindow(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('invalid_editorial_day');
  const local = new Date(day+'T00:00:00.000Z');
  if (!Number.isFinite(local.valueOf()) || local.toISOString().slice(0,10)!==day) throw new Error('invalid_editorial_day');
  const start=local.valueOf()-WAT_MS;
  return {from:new Date(start).toISOString(),to:new Date(start+DAY_MS).toISOString()};
}

/** @param {any} match */
export function verifiedDigestResult(match) {
  return FINAL.has(match.status) && ['espn','football-data'].includes(match.final_result_provider) &&
    Number.isFinite(Date.parse(match.final_result_verified_at)) &&
    Number.isSafeInteger(match.home_score) && match.home_score >= 0 &&
    Number.isSafeInteger(match.away_score) && match.away_score >= 0;
}

/** @param {any[]} matches @param {'editorial-preview'|'results-roundup'} task */
export function digestHighlights(matches, task, limit=4) {
  if(!Number.isSafeInteger(limit)||limit<1||limit>8)throw Error('editorial_highlight_limit_invalid');
  const eligible=matches.filter(m=>isEditorialCompetition(m.league) && (task==='editorial-preview'?SCHEDULED.has(m.status):verifiedDigestResult(m)));
  // Explicit, stable editorial sampling: one candidate per competition first.
  // Prefer recorded finals/knockout rounds, then chronological fixture order.
  const stageRank=m=>/^(FINAL|FINALS|Final|Finals)$/.test(m.stage||'')?2:/semi|quarter|knockout|round of/i.test(m.stage||'')?1:0;
  eligible.sort((a,b)=>stageRank(b)-stageRank(a)||a.match_date.localeCompare(b.match_date)||a.id.localeCompare(b.id));
  const chosen=[], leagues=new Set();
  for(const match of eligible) {
    if(chosen.length>=limit) break;
    if(!leagues.has(match.league)){chosen.push(match);leagues.add(match.league);}
  }
  for(const match of eligible) {
    if(chosen.length>=limit) break;
    if(!chosen.some(m=>m.id===match.id)) chosen.push(match);
  }
  return chosen;
}

// Escape all provider-controlled Markdown/HTML, including inline widget syntax.
const safeText=value=>String(value??'').replace(/[\r\n\t]+/g,' ').replace(/[\\\x60*_[\]{}()#+.!|<>~&]/g,'\\$&').trim();
const statusLabel=m=> {
  const s=String(m.status||'').toUpperCase();
  if (verifiedDigestResult(m)) return {'AET':'After extra time','PEN':'Penalties — recorded score, shootout total not supplied','AWARDED':'Awarded result'}[s]||'Final';
  if (FINAL.has(s)) return 'Final result awaiting verification';
  if (['POSTPONED','PST'].includes(s)) return 'Postponed';
  if (['CANCELLED','CANCELED','CANC'].includes(s)) return 'Cancelled';
  if (['SUSPENDED','SUSP','ABD','ABANDONED','INTERRUPTED'].includes(s)) return 'Interrupted / abandoned / suspended';
  if (SCHEDULED.has(s)) return 'Scheduled — result not available';
  return 'Result not yet verified';
};

/** @param {string} date */
export function localTimeMarkdown(date) {
  const stamp = new Date(date).toISOString();
  return '['+stamp.slice(0,10)+' '+stamp.slice(11,16)+' UTC](/__factsport-time/'+stamp+')';
}

/** @param {any[]} matches @param {'editorial-preview'|'results-roundup'} task @param {string} day @param {Array<{text:string,league:string|null}>} [paragraphs] */
export function renderDailyMatchCoverage(matches,task,day,paragraphs=[]) {
  if(!matches.length || matches.length>300 || new Set(matches.map(m=>m.id)).size!==matches.length) throw new Error('editorial_daily_coverage_invalid');
  const groups=new Map();
  for(const match of matches) {
    if(!UUID.test(match.id)||!Number.isFinite(Date.parse(match.match_date))) throw new Error('editorial_daily_match_invalid');
    if(!groups.has(match.league))groups.set(match.league,[]);
    groups.get(match.league).push(match);
  }
  // Put cross-competition overview first, then the prose for each competition
  // directly above its canonical fixtures/results. Each paragraph is used once.
  const lines=paragraphs.filter(p=>!p.league || !groups.has(p.league)).map(p=>p.text);
  lines.push('Matchday '+day+' · '+matches.length+' fixtures across the covered competitions at draft generation. Kickoff times are shown in your local time. Follow the match centres for updates.');
  const priority = [...new Set(paragraphs.map(p=>p.league).filter(Boolean))];
  const order = league=>priority.includes(league)?priority.indexOf(league):priority.length+Math.max(0,EDITORIAL_COMPETITIONS.indexOf(league));
  for(const [league,rows] of [...groups].sort((a,b)=>order(a[0])-order(b[0])||String(a[0]).localeCompare(String(b[0])))){
    lines.push('## '+safeText(league));
    lines.push(...paragraphs.filter(p=>p.league===league).map(p=>p.text));
    for(const m of rows){
      const time=localTimeMarkdown(m.match_date);
      const score=verifiedDigestResult(m)?' '+m.home_score+'–'+m.away_score+' ':' vs ';
      const detail=[m.stage,m.match_group].filter(Boolean).map(safeText).join(' · ');
      const label=safeText(m.home_team)+score+safeText(m.away_team);
      const status=task==='editorial-preview'&&SCHEDULED.has(m.status)?'Scheduled':statusLabel(m);
      lines.push('- '+time+' — ['+label+'](/match/'+m.id+') — '+status+(detail?' · '+detail:''));
    }
  }
  return lines.join('\n\n');
}
