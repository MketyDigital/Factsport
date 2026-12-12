/** Staging-only single recovery attempt after a known rejected roundup response.
 * The old ledger entry, credit charge and subject identity are retained.
 */
export const ROUNDUP_REJECTION = 'ai_editorial_claim_evidence_invalid';
/** @param {string} primary @param {any[]} rows @param {boolean} allowRecovery */
export function selectRoundupSubject(primary,rows,allowRecovery){
  if(!rows.length)return primary;
  if(!allowRecovery||rows.length!==1)return null;
  const r=rows[0];
  if(r.subject_key!==primary||r.status!=='skipped'||r.error_code!==ROUNDUP_REJECTION||r.article_id!=null||r.revision_id!=null)return null;
  return primary+'-retry1';
}
/** @param {any[]} catalog @param {any[]} facts */
export function roundupResultHints(catalog,facts){
  return facts.map(f=>{
    const fields=['home_team','away_team','home_score','away_score'];
    const refs=fields.map(path=>catalog.find(r=>r.sourceId===f.id&&r.path===path)?.ref);
    if(refs.some(ref=>!Number.isSafeInteger(ref)))throw Error('ai_editorial_result_coverage_invalid');
    return {match:f.home_team+' vs '+f.away_team,league:f.league,requiredRefs:refs};
  });
}
