'use strict';
// No bench player, duplicate name or mixed unknown roster may complete an XI.
function startingXI(roster){
  if(!Array.isArray(roster))return [];
  const names=roster.map(p=>({name:typeof p==='string'?p:p?.name||p?.player?.name||p?.playerName,starter:typeof p?.is_starter==='boolean'?p.is_starter:typeof p?.starter==='boolean'?p.starter:null}));
  const explicit=names.some(p=>p.starter!==null);
  const candidates=explicit?names.filter(p=>p.starter===true):names.length===11?names:[];
  const result=candidates.map(p=>typeof p.name==='string'?p.name.trim():'');
  if(result.length!==11||result.some(n=>!n||n.length>150||/^(unknown|tbd|player)$/i.test(n))||new Set(result.map(n=>n.normalize('NFKC').toLowerCase().replace(/\s+/g,' '))).size!==11)return [];
  return result;
}
function completeLineups(value){return startingXI(value?.home).length===11&&startingXI(value?.away).length===11;}
module.exports={startingXI,completeLineups};
