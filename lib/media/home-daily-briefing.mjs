// Only classify public, published daily digests by the scheduler's exact slug
// contract. Do not infer editorial type from headlines or fabricate missing slots.
export function selectDailyBriefing(rows, now=new Date()){
 const cutoff=now.getTime();
 if(!Number.isFinite(cutoff)||!Array.isArray(rows))return [];
 const selected=new Map();
 for(const row of rows){
  if(!row||row.origin!=='automated'||typeof row.slug!=='string'||typeof row.title!=='string'||!row.title.trim())continue;
  const match=/^(morning-football-preview|evening-football-roundup)-(\d{4}-\d{2}-\d{2})$/.exec(row.slug);
  if(!match||typeof row.published_at!=='string')continue;
  const published=Date.parse(row.published_at),day=Date.parse(match[2]+'T00:00:00Z');
  if(!Number.isFinite(published)||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==match[2]||published>cutoff||cutoff-published>72*3600000||day>cutoff+24*3600000||cutoff-day>96*3600000)continue;
  const kind=match[1]==='morning-football-preview'?'morning':'evening';
  const previous=selected.get(kind);
  if(!previous||published>previous.published)selected.set(kind,{kind,day:match[2],published,article:row});
 }
 return [...selected.values()].sort((a,b)=>b.published-a.published);
}
