// Pure policy shared by the newsroom and server. Never trust a client-supplied origin.
export function isHumanManagedEditorial(origin) {
  return origin === 'manual' || origin === 'ai_assisted';
}
export function canPublishEditorialRevision(origin, status, hasHumanApproval) {
  if (status === 'approved') return hasHumanApproval === true;
  return isHumanManagedEditorial(origin) && (status === 'draft' || status === 'in_review');
}
