// Public fixture data only. The guide is a bounded selection, not a claim
// that these are the biggest games in world football.
export function selectMatchdayGuide(matches, featured, now, league) {
 const start=now.getTime(),end=start+48*3600000;
 if(!Number.isFinite(start))return [];
 const ranks=new Map((featured||[]).filter(r=>r?.id).map((r,i)=>[String(r.id),i]));
 const unique=new Map(),canonicalIds=new Set((matches||[]).filter(r=>r?.id).map(r=>String(r.id)));
 const candidates=[...(matches||[]),...(featured||[]).filter(r=>!canonicalIds.has(String(r?.id)))];
 for(const row of candidates){
  if(!row?.id||!row.home_team||!row.away_team||!row.league||(league&&row.league!==league))continue;
  const date=Date.parse(row.match_date),status=String(row.status||'').trim().toUpperCase();
  if(!Number.isFinite(date)||date<start||date>end||!['PRE_MATCH','SCHEDULED','PRE','NS','UPCOMING','TIMED'].includes(status))continue;
  if(!unique.has(String(row.id)))unique.set(String(row.id),row);
 }
 const ordered=[...unique.values()].sort((a,b)=>(ranks.get(String(a.id))??Infinity)-(ranks.get(String(b.id))??Infinity)||Date.parse(a.match_date)-Date.parse(b.match_date)||String(a.id).localeCompare(String(b.id)));
 const selected=[],seen=new Set();
 for(const row of ordered){if(seen.has(row.league))continue;selected.push(row);seen.add(row.league);if(selected.length===4)return selected;}
 for(const row of ordered){if(!selected.includes(row))selected.push(row);if(selected.length===4)break;}
 return selected;
}
export function selectFeaturedAnalysis(rows, excludedSlugs, now) {
 const end=now.getTime(),start=end-7*86400000,seen=new Set(excludedSlugs||[]);
 if(!Number.isFinite(end))return [];
 return (rows||[]).filter(row=>{
  if(!row?.slug||!row.title?.trim()||seen.has(row.slug)||!Array.isArray(row.tags)||!row.tags.includes('Match analysis'))return false;
  const published=Date.parse(row.published_at);
  if(!Number.isFinite(published)||published<start||published>end)return false;
  seen.add(row.slug);return true;
 }).slice(0,3);
}
