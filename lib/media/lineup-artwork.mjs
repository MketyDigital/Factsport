import lineupPolicy from '../live/starting-xi.cjs';

const clean=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
export function formationRows(value){
 if(typeof value!=='string'||!/^\d(?:-\d){1,4}$/.test(value))return null;
 const counts=value.split('-').map(Number);
 return counts.every(n=>n>=1&&n<=5)&&counts.reduce((a,b)=>a+b,0)===10?[1,...counts]:null;
}
// Only immutable, public, confirmed starting XI data. No external images or
// guessed tactical assignments. A formation diagram describes the reported
// shape, not the position of any named individual.
export function lineupArtworkSnapshot(lineups){
 if(!lineupPolicy.completeLineups(lineups))return null;
 const side=key=>{
  const roster=lineups[key],names=lineupPolicy.startingXI(roster);
  const formation=clean(lineups.formations?.[key],20);
  return {formation:formationRows(formation)?formation:null,players:names.map(name=>{
   const row=roster.find(p=>{
    const candidate=typeof p==='string'?p:p?.name||p?.player?.name||p?.playerName;
    return typeof candidate==='string'&&candidate.trim()===name&&p?.is_starter!==false&&p?.starter!==false;
   });
   const number=String(row?.number??'').trim();
   return {name:clean(name,150),number:/^\d{1,3}$/.test(number)?number:null};
  })};
 };
 return {home:side('home'),away:side('away')};
}
// Accept already-minimized snapshots from immutable event payloads only after
// validating them again. This also supports reconstructing the original spec.
export function lineupArtworkFromSnapshot(value){
 if(!value||!Array.isArray(value.home?.players)||!Array.isArray(value.away?.players))return null;
 return lineupArtworkSnapshot({home:value.home.players,away:value.away.players,formations:{home:value.home.formation,away:value.away.formation}});
}
export function sameArtworkSpec(a,b){
 if(!a||!b)return false;
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}
