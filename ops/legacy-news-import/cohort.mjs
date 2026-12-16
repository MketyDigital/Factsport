import {createHash} from 'node:crypto';
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const columns='id,slug,title,body,content,image_url,team_1_logo,team_2_logo,author,category,created_at,original_source_id,is_headline,is_breaking';
export function classifyLegacyNews(row){
 const slug=String(row.slug||'').toLowerCase();
 if(/^daily-briefing-\d{4}-\d{2}-\d{2}$|^matchday-roundup-\d{4}-\d{2}-\d{2}$/.test(slug))return 'known_automated';
 if(/(?:^|-)(?:round-?up|daily-briefing|daily-preview|daily-summary|morning-preview|evening-summary)(?:-|$)/.test(slug))return 'automation_review_excluded';
 return 'editorial_review';
}
export const digest=row=>createHash('sha256').update(JSON.stringify(Object.fromEntries(columns.split(',').map(k=>[k,row[k]??null])))).digest('hex');
export const body=row=>typeof row.body==='string'&&row.body.trim()?row.body:typeof row.content==='string'?row.content:'';

export function selectAuditedCandidates(rows){
 if(!Array.isArray(rows))throw Error('invalid_source');
 const start=Date.parse('2026-01-29T00:00:00Z'),end=Date.parse('2026-07-20T00:00:00Z');
 const result=rows.filter(r=>Date.parse(r.created_at)>=start&&Date.parse(r.created_at)<end&&classifyLegacyNews(r)==='editorial_review'&&!/round-?up/i.test(r.slug));
 if(result.length!==42||new Set(result.map(r=>r.id)).size!==42||new Set(result.map(r=>r.slug)).size!==42)throw Error('audit_cohort_mismatch');
 for(const r of result){
  if(!uuid.test(r.id)||typeof r.slug!=='string'||!r.slug.trim()||typeof r.title!=='string'||[r.slug,r.title,r.body,r.content,r.author,r.category].some(v=>typeof v==='string'&&v.includes('\0')))throw Error('candidate_validation');
 }
 if(new Set(result.map(r=>archiveFields(r).slug)).size!==42)throw Error('archive_slug_conflict');
 return result.sort((a,b)=>a.id.localeCompare(b.id));
}

/** New CMS fields are editable, original source fields remain immutable provenance.
 * Legacy articles with invalid URLs require redirect review before publication. */
export function archiveFields(r){
 const sourceTitle=r.title,sourceSlug=r.slug;
 const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sourceSlug)&&sourceSlug.length<=180?sourceSlug:'legacy-'+r.id.toLowerCase();
 const trimmedTitle=sourceTitle.trim();
 const title=Array.from(trimmedTitle).length>=5?Array.from(trimmedTitle).slice(0,240).join(''):'Legacy article — '+(trimmedTitle||r.id);
 const sourceAuthor=String(r.author??'').trim();
 const author=Array.from(sourceAuthor).length>=2?Array.from(sourceAuthor).slice(0,120).join(''):'FactSport Desk';
 const text=body(r);
 return {slug,title,author,body:text,slugAdjusted:slug!==sourceSlug,titleAdjusted:title!==sourceTitle,authorAdjusted:author!==r.author,needsBodyReview:!text.trim()||text.length>100000};
}
export function archiveCounts(rows){
 const fields=rows.map(archiveFields);
 return {slugAdjusted:fields.filter(x=>x.slugAdjusted).length,titleAdjusted:fields.filter(x=>x.titleAdjusted).length,authorAdjusted:fields.filter(x=>x.authorAdjusted).length,needsBodyReview:fields.filter(x=>x.needsBodyReview).length};
}
