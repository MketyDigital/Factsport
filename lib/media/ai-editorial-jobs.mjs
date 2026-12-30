const encoder = new TextEncoder();

export async function fingerprintAiFacts(facts) {
  const bytes = encoder.encode(JSON.stringify(facts));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

const TOP_LEVEL_CLAIM_FIELDS = new Set([
  'league', 'home_team', 'away_team', 'match_date', 'status', 'home_score', 'away_score',
  'venue', 'stage', 'match_group', 'source', 'source_updated_at',
  'final_result_provider', 'final_result_verified_at', 'event_count',
]);

function isClaimValue(value) {
  return (typeof value === 'string' && value.trim().length > 0 && value.length <= 500) ||
    (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';
}

function claimableFactFields(fact) {
  const fields = new Map();
  for (const key of TOP_LEVEL_CLAIM_FIELDS) {
    if (isClaimValue(fact?.[key])) fields.set(key, fact[key]);
  }

  const addNested = (value, prefix, depth = 0) => {
    if (depth >= 7 || !value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key) || ['__proto__','constructor','prototype'].includes(key)) continue;
      const path = `${prefix}.${key}`;
      if (isClaimValue(child)) fields.set(path, child);
      else addNested(child, path, depth + 1);
    }
  };
  addNested(fact?.stats, 'stats');
  for (const key of ['season','lineups','referees','detail_source','home_recent','away_recent','head_to_head','home_standing','away_standing','competition_table','competition_progression']) {
    const value = fact?.context?.[key];
    if (isClaimValue(value)) fields.set(`context.${key}`, value);
    else addNested(value, `context.${key}`);
  }

  if (Array.isArray(fact?.match_events)) {
    fact.match_events.slice(0, 200).forEach((event, index) => {
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      for (const key of ['time', 'type', 'text', 'player', 'team']) {
        const value = event[key];
        if (isClaimValue(value)) fields.set(`match_events.${index}.${key}`, value);
      }
    });
  }
  return fields;
}

/** @param {any[]} sourceFacts */
export function buildAiEvidenceCatalog(sourceFacts) {
  if (!Array.isArray(sourceFacts) || sourceFacts.length < 1 || sourceFacts.length > 12 ||
      sourceFacts.some(f => !f || typeof f.id !== 'string' || !f.id) ||
      new Set(sourceFacts.map(f => f.id)).size !== sourceFacts.length) throw new Error('ai_editorial_source_snapshot_invalid');
  const catalog = [];
  for (const fact of sourceFacts) {
    for (const [path,value] of claimableFactFields(fact)) {
      catalog.push({ref:catalog.length+1,sourceId:fact.id,path,value});
    }
  }
  // Retain the original reference order for small snapshots. For rich
  // snapshots keep every match's core facts first, then distribute the
  // remaining byte budget fairly across matches. References are rebuilt by
  // the validator with this same deterministic function.
  const byteSize=items=>encoder.encode(JSON.stringify(items)).length;
  const budget=120_000;
  if(byteSize(catalog)<=budget)return catalog;
  const out=[];
  let bytes=2;
  const add=item=>{
    const next={...item,ref:out.length+1};
    const size=encoder.encode(JSON.stringify(next)).length+(out.length?1:0);
    if(bytes+size>budget)return false;
    out.push(next);bytes+=size;return true;
  };
  for(const entry of catalog.filter(item=>TOP_LEVEL_CLAIM_FIELDS.has(item.path))){
    if(!add(entry))throw new Error('editorial_core_evidence_too_large');
  }
  const priority=p=>p.startsWith('context.competition_progression')||p.startsWith('context.home_standing')||p.startsWith('context.away_standing')?0:
    p.startsWith('stats.')||p.startsWith('match_events.')?1:
    p.startsWith('context.competition_table')?3:2;
  const queues=sourceFacts.map(f=>catalog.filter(item=>item.sourceId===f.id&&!TOP_LEVEL_CLAIM_FIELDS.has(item.path)).sort((a,b)=>priority(a.path)-priority(b.path)));
  for(let i=0;i<Math.max(...queues.map(q=>q.length));i++){
    for(const q of queues)if(q[i])add(q[i]);
  }
  return out;
}

/**
 * Require every paragraph to disclose exact canonical field/value evidence.
 * This verifies that the cited field exists in the supplied snapshot; it is
 * not a natural-language entailment proof, so a human editor still reviews it.
 */
/**
 * @param {string} content
 * @param {any[]} sourceFacts
 * @param {'editorial-preview'|'match-analysis'|'results-roundup'} [task]
 * @param {boolean} [requireCatalogRefs]
 */
export function validateAiEditorialBody(content, sourceFacts, task, requireCatalogRefs = false) {
  if (typeof content !== 'string' || content.length > 32_000) throw new Error('ai_editorial_output_invalid');
  let value;
  // Only remove a single complete outer JSON fence. Never extract fragments,
  // repair truncated JSON, discard surrounding prose or make another AI call.
  const trimmed = content.trim();
  const fenced = /^\x60\x60\x60(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60$/i.exec(trimmed);
  try { value = JSON.parse(fenced ? fenced[1] : trimmed); } catch { throw new Error('ai_editorial_output_not_json'); }
  // V6 references are issued by the server for this exact snapshot.
  // The model never needs to construct a field path or repeat a value.
  const maxRefs = requireCatalogRefs && task==='results-roundup' ? 12 : 8;
  if (requireCatalogRefs) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).join(',') !== 'paragraphs' || !Array.isArray(value.paragraphs)) {
      throw new Error('ai_editorial_output_schema_invalid');
    }
    const catalog = buildAiEvidenceCatalog(sourceFacts);
    value = {paragraphs:value.paragraphs.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          Object.keys(item).sort().join(',') !== 'refs,text' ||
          typeof item.text !== 'string' || !Array.isArray(item.refs) ||
          item.refs.length < 1 || item.refs.length > maxRefs) throw new Error('ai_editorial_claim_evidence_invalid');
      const claims = item.refs.map(ref => {
        if (!Number.isSafeInteger(ref) || ref < 1 || ref > catalog.length) throw new Error('ai_editorial_claim_field_invalid');
        const {sourceId,path,value} = catalog[ref-1];
        return {sourceId,path,value};
      });
      return {text:item.text,claims};
    })};
  }
  // Compact v5 wire representation avoids repeating the entire article twice.
  // Normalize to the existing evidence contract, preserving every claim.
  if (value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).join(',') === 'paragraphs' && Array.isArray(value.paragraphs)) {
    const items = value.paragraphs;
    if (items.some(item => !item || typeof item !== 'object' || Array.isArray(item) ||
      Object.keys(item).sort().join(',') !== 'claims,text' || typeof item.text !== 'string' ||
      !item.text.trim() || item.text.trim().includes('\n'))) {
      throw new Error('ai_editorial_output_schema_invalid');
    }
    value = {bodyMarkdown:items.map(item=>item.text.trim()).join('\n\n'), claimEvidence:items};
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'bodyMarkdown,claimEvidence') {
    throw new Error('ai_editorial_output_schema_invalid');
  }
  // A single highlighted result can be a concise paragraph. The daily
  // coverage renderer supplies the remaining factual coverage; do not pad
  // that paragraph with unsupported claims merely to meet a length floor.
  const singleResultRoundup = task === 'results-roundup' && requireCatalogRefs && Array.isArray(sourceFacts) && sourceFacts.length === 1 && Array.isArray(value.claimEvidence) && value.claimEvidence.length === 1;
  if (typeof value.bodyMarkdown !== 'string' || value.bodyMarkdown.trim().length < (singleResultRoundup ? 20 : 120) || value.bodyMarkdown.length > 24_000 ||
      typeof value.claimEvidence !== 'object' || !Array.isArray(value.claimEvidence) ||
      value.claimEvidence.length < (singleResultRoundup ? 1 : 2) || value.claimEvidence.length > 12) {
    throw new Error('ai_editorial_output_content_invalid');
  }
  const paragraphs = value.bodyMarkdown.trim().split(/\n\s*\n/).map((paragraph) => paragraph.trim());
  if (paragraphs.length !== value.claimEvidence.length || paragraphs.some((paragraph) =>
    !paragraph || paragraph.includes('\n') || /<[^>]*>|https?:\/\/|\[[^\]]+\]\(/i.test(paragraph) ||
    /\b(as an ai|language model|delve into|in the ever-evolving|rich tapestry)\b/i.test(paragraph))) {
    throw new Error('ai_editorial_claim_coverage_invalid');
  }
  if (!Array.isArray(sourceFacts) || sourceFacts.length < 1 || sourceFacts.length > 12 ||
      sourceFacts.some((fact) => !fact || typeof fact.id !== 'string' || !fact.id)) {
    throw new Error('ai_editorial_source_snapshot_invalid');
  }
  if (new Set(sourceFacts.map((fact) => fact.id)).size !== sourceFacts.length) {
    throw new Error('ai_editorial_source_snapshot_ambiguous');
  }
  const sources = new Map(sourceFacts.map((fact) => [fact.id, claimableFactFields(fact)]));
  const refs = value.claimEvidence.map((claim, index) => {
    if (!claim || typeof claim !== 'object' || Array.isArray(claim) ||
        Object.keys(claim).sort().join(',') !== 'claims,text' ||
        typeof claim.text !== 'string' || claim.text.trim() !== paragraphs[index] ||
        !Array.isArray(claim.claims) || claim.claims.length < 1 || claim.claims.length > maxRefs) {
      throw new Error('ai_editorial_claim_evidence_invalid');
    }
    const seen = new Set();
    const verifiedClaims = claim.claims.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          Object.keys(item).sort().join(',') !== 'path,sourceId,value' ||
          typeof item.sourceId !== 'string' || typeof item.path !== 'string' ||
          !/^(?:league|home_team|away_team|match_date|status|home_score|away_score|venue|stage|match_group|source|source_updated_at|final_result_provider|final_result_verified_at|event_count|stats(?:\.[a-zA-Z0-9_-]{1,64}){1,7}|context(?:\.[a-zA-Z0-9_-]{1,64}){1,8}|match_events\.\d{1,3}\.(?:time|type|text|player|team))$/.test(item.path)) {
        throw new Error('ai_editorial_claim_field_invalid');
      }
      const fields = sources.get(item.sourceId);
      if (!fields || !fields.has(item.path) || !isClaimValue(item.value) ||
          typeof fields.get(item.path) !== typeof item.value || fields.get(item.path) !== item.value) {
        throw new Error('ai_editorial_claim_field_value_mismatch');
      }
      const key = `${item.sourceId}\u0000${item.path}`;
      if (seen.has(key)) throw new Error('ai_editorial_claim_duplicate');
      seen.add(key);
      return { sourceId: item.sourceId, path: item.path, value: item.value };
    });
    return { paragraph: index + 1, claims: verifiedClaims };
  });
  if (task === 'results-roundup' || task === 'match-analysis') {
    for (const fact of sourceFacts) {
      const paths = new Set(refs.flatMap(ref => ref.claims).filter(claim => claim.sourceId === fact.id).map(claim => claim.path));
      if (!['home_team','away_team','home_score','away_score'].every(path => paths.has(path))) {
        throw new Error('ai_editorial_result_coverage_invalid');
      }
    }
  }
  return { bodyMarkdown: paragraphs.join('\n\n'), claimSourceRefs: refs };
}

// A provider refresh can advance ingestion bookkeeping while the complete
// projected football facts are unchanged. Do not confuse it with a correction.
// Keep the exact original snapshot hash in the generation ledger; this is
// only a freshness comparison against a newly selected, still-eligible source.
// A cited update time is evidence, never ignorable metadata.
/** @param {any[]} original @param {any[]} latest @param {any[]} claims */
export function sameEditorialSourceFacts(original, latest, claims) {
  if (!Array.isArray(original) || !Array.isArray(latest) || !Array.isArray(claims) ||
      !original.length || original.length !== latest.length) return false;
  return original.every((before, index) => {
    const after = latest[index];
    if (!before || !after || typeof before.id !== 'string' || before.id !== after.id) return false;
    if (JSON.stringify(before) === JSON.stringify(after)) return true;
    const {version: oldVersion, source_updated_at: oldUpdated, ...oldFacts} = before;
    const {version: newVersion, source_updated_at: newUpdated, ...newFacts} = after;
    // Exact comparison of every other field, including final-result verification,
    // scores, status, kickoff, stats, events, standings and historical context.
    if (JSON.stringify(oldFacts) !== JSON.stringify(newFacts) ||
        !Number.isSafeInteger(oldVersion) || !Number.isSafeInteger(newVersion) ||
        oldVersion < 0 || newVersion < oldVersion) return false;
    if (oldUpdated === newUpdated) return true;
    if (claims.some(claim => claim.sourceId === before.id && claim.path === 'source_updated_at')) return false;
    if (typeof oldUpdated !== 'string' || typeof newUpdated !== 'string') return false;
    const oldTime=Date.parse(oldUpdated),newTime=Date.parse(newUpdated);
    return Number.isFinite(oldTime) && Number.isFinite(newTime) && newTime > oldTime;
  });
}
