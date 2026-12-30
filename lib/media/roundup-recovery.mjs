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

/** Match the roundup output contract to the exact number of highlighted results.
 * Never change the validator, claim references, provider budget or retry policy.
 * @param {string} base @param {number} count */
export function roundupOutputContract(base,count){
  if(!Number.isSafeInteger(count)||count<1||count>12)throw Error('editorial_roundup_count_invalid');
  const paragraphRule='Write 2–5 substantive paragraphs for an individual match or 2–12 for a multi-match story, within 4096 output tokens.';
  if(!base.includes(paragraphRule)||!base.includes('1 to 8 integer IDs'))throw Error('editorial_roundup_contract_invalid');
  return base.replace('1 to 8 integer IDs','4 to 12 integer IDs')
    .replace(paragraphRule,'Write exactly '+count+' substantive result '+(count===1?'paragraph':'paragraphs')+', one per roundupHints entry, within 4096 output tokens.')
    +' Copy the four requiredRefs of each roundupHints entry into that paragraph’s refs; add only directly supporting integer IDs for the same match (maximum 12 total). Each paragraph object must contain exactly text and refs; no nested claims, string IDs or repeated IDs. No separate overview. Include each highlighted result once.';
}
