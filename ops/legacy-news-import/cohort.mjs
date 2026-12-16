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
 for(const r of result)if(!uuid.test(r.id)||typeof r.slug!=='string'||r.slug.length>180||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug)||typeof r.title!=='string'||r.title.length<5||r.title.length>240||!body(r).trim()||body(r).length>100000)throw Error('candidate_validation');
 return result.sort((a,b)=>a.id.localeCompare(b.id));
}
