import lineupPolicy from '../live/starting-xi.cjs';
// Canonical metadata enrichment: only validated nonempty provider evidence.
// A partial response cannot erase a previously recorded side or official list.
const clean=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():null;
const arr=value=>Array.isArray(value)?value:[];
const obj=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
function players(value){
 const list=arr(value);
 if(!list.length||list.length>50)return [];
 const rows=list.flatMap(p=>{
  const name=clean(p?.name,150);
  if(!name)return [];
  return [{name,number:clean(String(p.number??''),12),position:clean(p.position,20),is_starter:typeof p.is_starter==='boolean'?p.is_starter:null}];
 });
 return rows;
}
export function mergeMatchMetadata(match,summary){
 const result={};
 const old=obj(match.lineups),incoming=obj(summary?.lineups),formations={...obj(old.formations)};
 const next={...old};
 let touched=false;
 for(const side of ['home','away']){
  const roster=players(incoming[side]),previous=arr(old[side]);
  // Reject a smaller roster rather than replacing richer evidence with partial data.
  const complete=lineupPolicy.startingXI(roster).length===11;
  const wasComplete=lineupPolicy.startingXI(previous).length===11;
  if(roster.length&&(complete||(!wasComplete&&roster.length>=previous.length))){next[side]=roster;touched=true;}
  const formation=clean(obj(incoming.formations)[side],30);
  if(formation&&/^\d(?:-\d){1,4}$/.test(formation)){formations[side]=formation;touched=true;}
 }
 if(touched){next.formations=formations;result.lineups=next;}
 const officials=arr(summary?.referees);
 if(officials.length&&officials.length<=20){
  const names=[...new Set(officials.map(x=>clean(x,150)).filter(Boolean))];
  if(names.length&&names.length>=arr(match.referees).length)result.referees=names;
 }
 const venue=clean(summary?.venue,300);
 if(venue&&!clean(match.venue,300))result.venue=venue;
 const season=String(summary?.season??'');
 if(/^(?:19|20|21)\d{2}$/.test(season)&&!clean(match.season,32))result.season=season;
 return result;
}
