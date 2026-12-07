const encoder = new TextEncoder();

export async function fingerprintAiFacts(facts) {
  const bytes = encoder.encode(JSON.stringify(facts));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

/**
 * Provider output is accepted only as JSON with a source reference attached to
 * every rendered paragraph. This checks reference coverage, not whether a human
 * would judge the sentence to be true; publication still requires review.
 */
export function validateAiEditorialBody(content, allowedSourceIds) {
  if (typeof content !== 'string' || content.length > 32_000) throw new Error('ai_editorial_output_invalid');
  let value;
  try { value = JSON.parse(content); } catch { throw new Error('ai_editorial_output_not_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'bodyMarkdown,claimEvidence') {
    throw new Error('ai_editorial_output_schema_invalid');
  }
  if (typeof value.bodyMarkdown !== 'string' || value.bodyMarkdown.length < 120 || value.bodyMarkdown.length > 24_000 ||
      typeof value.claimEvidence !== 'object' || !Array.isArray(value.claimEvidence) ||
      value.claimEvidence.length < 2 || value.claimEvidence.length > 12) {
    throw new Error('ai_editorial_output_content_invalid');
  }
  const paragraphs = value.bodyMarkdown.trim().split(/\n\s*\n/).map((paragraph) => paragraph.trim());
  if (paragraphs.length !== value.claimEvidence.length || paragraphs.some((paragraph) =>
    !paragraph || paragraph.includes('\n') || /<[^>]*>|https?:\/\/|\[[^\]]+\]\(/i.test(paragraph) ||
    /\b(as an ai|language model|delve into|in the ever-evolving|rich tapestry)\b/i.test(paragraph))) {
    throw new Error('ai_editorial_claim_coverage_invalid');
  }
  const allowed = new Set(allowedSourceIds);
  const refs = value.claimEvidence.map((claim, index) => {
    if (!claim || typeof claim !== 'object' || Array.isArray(claim) ||
        Object.keys(claim).sort().join(',') !== 'sourceIds,text' ||
        typeof claim.text !== 'string' || claim.text.trim() !== paragraphs[index] ||
        !Array.isArray(claim.sourceIds) || claim.sourceIds.length < 1 || claim.sourceIds.length > 8 ||
        claim.sourceIds.some((id) => typeof id !== 'string' || !allowed.has(id))) {
      throw new Error('ai_editorial_claim_source_reference_invalid');
    }
    return { paragraph: index + 1, sourceIds: [...new Set(claim.sourceIds)] };
  });
  return { bodyMarkdown: paragraphs.join('\n\n'), claimSourceRefs: refs };
}
