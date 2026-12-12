// Daily editorial coverage is deterministic, independent of model output.
const DAY_MS = 86400000;
const WAT_MS = 3600000;
const FINAL = new Set(['FT','FINISHED','AET','PEN','AWARDED']);
const SCHEDULED = new Set(['SCHEDULED','TIMED','NS','PRE_MATCH']);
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
export function digestHighlights(matches, task) {
  const eligible=matches.filter(m=>task==='editorial-preview'?SCHEDULED.has(m.status):verifiedDigestResult(m));
  // Explicit, stable editorial sampling: one candidate per competition first.
  // Prefer recorded finals/knockout rounds, then chronological fixture order.
  const stageRank=m=>/^(FINAL|FINALS|Final|Finals)$/.test(m.stage||'')?2:/semi|quarter|knockout|round of/i.test(m.stage||'')?1:0;
  eligible.sort((a,b)=>stageRank(b)-stageRank(a)||a.match_date.localeCompare(b.match_date)||a.id.localeCompare(b.id));
  const chosen=[], leagues=new Set();
  for(const match of eligible) {
    if(chosen.length>=4) break;
    if(!leagues.has(match.league)){chosen.push(match);leagues.add(match.league);}
  }
  for(const match of eligible) {
    if(chosen.length>=4) break;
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

/** @param {any[]} matches @param {'editorial-preview'|'results-roundup'} task @param {string} day */
export function renderDailyMatchCoverage(matches,task,day) {
  if(!matches.length || matches.length>300 || new Set(matches.map(m=>m.id)).size!==matches.length) throw new Error('editorial_daily_coverage_invalid');
  const groups=new Map();
  for(const match of matches) {
    if(!UUID.test(match.id)||!Number.isFinite(Date.parse(match.match_date))) throw new Error('editorial_daily_match_invalid');
    if(!groups.has(match.league))groups.set(match.league,[]);
    groups.get(match.league).push(match);
  }
  const lines=['## '+(task==='editorial-preview'?'Full matchday schedule':'Full matchday results and outstanding fixtures'),
    'Matchday '+day+' (WAT). '+matches.length+' fixtures in the Factsport database at draft generation. Times and results may change; follow each match centre for the latest information.'];
  for(const [league,rows] of [...groups].sort((a,b)=>String(a[0]).localeCompare(String(b[0])))){
    lines.push('### '+safeText(league));
    for(const m of rows){
      const time=new Date(Date.parse(m.match_date)+WAT_MS).toISOString().slice(11,16)+' WAT';
      const score=verifiedDigestResult(m)?' '+m.home_score+'–'+m.away_score+' ':' vs ';
      const detail=[m.stage,m.match_group].filter(Boolean).map(safeText).join(' · ');
      const label=safeText(m.home_team)+score+safeText(m.away_team);
      const status=task==='editorial-preview'&&SCHEDULED.has(m.status)?'Scheduled':statusLabel(m);
      lines.push('- '+time+' — ['+label+'](/match/'+m.id+') — '+status+(detail?' · '+detail:''));
    }
  }
  return lines.join('\n\n');
}
