import {sameTeamIdentity} from '../ingestion/factsport-team-identity.mjs';
// Match-only table: at most the immediate neighbour above and below each
// uniquely resolved participant. Preserve provider rank/group, never simulate.
export function matchStandingSnippet(rows,home,away){
 const groups=new Map();
 for(const r of Array.isArray(rows)?rows:[]){
  if(!Number.isSafeInteger(Number(r.position))||Number(r.position)<1||!r.team_name)continue;
  const key=r.match_group||'League';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
 }
 const participants=[home,away].filter(n=>typeof n==='string'&&n.trim());
 const all=[...groups.entries()].flatMap(([group,rs])=>rs.map(r=>({group,r})));
 const chosen=new Set();
 for(const name of participants){
  const candidates=all.filter(({r})=>sameTeamIdentity(r.team_name,name)||sameTeamIdentity(r.team_short_name,name));
  if(candidates.length===1)chosen.add(candidates[0].r);
 }
 return [...groups.entries()].flatMap(([group,rs])=>{
  const sorted=[...rs].sort((a,b)=>Number(a.position)-Number(b.position));
  const keep=new Set();
  sorted.forEach((r,i)=>{if(chosen.has(r))for(const j of [i-1,i,i+1])if(j>=0&&j<sorted.length)keep.add(j);});
  if(!keep.size)return [];
  return [{group,rows:[...keep].sort((a,b)=>a-b).map(i=>({...sorted[i],participant:chosen.has(sorted[i])}))}];
 });
}
