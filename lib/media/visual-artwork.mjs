import {lineupArtworkSnapshot,lineupArtworkFromSnapshot} from './lineup-artwork.mjs';
// Durable artwork specifications. Canonical crest and local stadium assets are
// resolved by the server renderer, never by model-generated or browser URLs.
const clean=(v,max=120)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
export const ARTWORK_VERSION='factsport-editorial-crest-v2';
/** @param {any} data */
export function editorialLeadMatch(data){
 const facts=Array.isArray(data?.facts)?data.facts.filter(f=>typeof f?.id==='string'&&typeof f.home_team==='string'&&f.home_team.trim()&&typeof f.away_team==='string'&&f.away_team.trim()):[];
 if(data?.team_1_name&&data?.team_2_name)return facts.find(f=>f.home_team===data.team_1_name&&f.away_team===data.team_2_name);
 return facts[0];
}
const THEMES={
 preview:{label:'MATCH PREVIEW',accent:'#60e5fa',ink:'#154e88',scene:'stadium'},
 roundup:{label:'RESULTS ROUNDUP',accent:'#ffd26b',ink:'#6d4325',scene:'scoreboard'},
 analysis:{label:'MATCH ANALYSIS',accent:'#8df2b7',ink:'#155b55',scene:'tactics'},
 transfer:{label:'TRANSFER DESK',accent:'#c6b8ff',ink:'#473a8e',scene:'stadium'},
 news:{label:'FOOTBALL REPORT',accent:'#7edcff',ink:'#174777',scene:'stadium'},
 goal:{label:'GOAL UPDATE',accent:'#ffdc6a',ink:'#85501b',scene:'stadium'},
 live:{label:'LIVE MATCH',accent:'#ff9ca9',ink:'#842d4a',scene:'stadium'},
 kickoff:{label:'KICKOFF',accent:'#6fe5ff',ink:'#174e88',scene:'stadium'},
 halftime:{label:'HALF TIME',accent:'#ffdc6a',ink:'#755023',scene:'scoreboard'},
 fulltime:{label:'FULL TIME',accent:'#ffd26b',ink:'#6d4325',scene:'scoreboard'},
 lineups:{label:'STARTING LINEUPS',accent:'#8df2b7',ink:'#155b55',scene:'tactics'},
 correction:{label:'SCORE CORRECTION',accent:'#ffd26b',ink:'#704522',scene:'scoreboard'},
 penalty:{label:'PENALTY AWARDED',accent:'#ffd26b',ink:'#704522',scene:'stadium'},
};
const EVENT_TYPES={goals:'goal',kickoff:'kickoff',halftime:'halftime',fulltime:'fulltime',lineups:'lineups',var_overturn:'correction',penalty_awarded:'penalty'};
const verifiedScore=v=>Number.isSafeInteger(v)&&v>=0&&v<=99;
/** @param {any} data */
export function editorialArtworkSpec(data={}){
 const slug=clean(data.slug,240),title=clean(data.title,130)||'Football news';
 const tags=Array.isArray(data.tags)?data.tags.map(t=>clean(t,50).toLowerCase()):[];
 const type=data.task==='results-roundup'||slug.startsWith('evening-football-roundup-')||tags.includes('evening roundup')?'roundup':
 data.task==='match-analysis'||slug.startsWith('ai-match-analysis-')||tags.includes('match analysis')?'analysis':
 data.task==='editorial-preview'||slug.startsWith('morning-football-preview-')||slug.startsWith('ai-match-preview-')||tags.includes('morning preview')||tags.includes('match preview')?'preview':
 clean(data.category,80).toLowerCase()==='transfers'?'transfer':'news';
 const facts=Array.isArray(data.facts)?data.facts.slice(0,3):[];
 const lines=facts.flatMap(f=>{
  const home=clean(f?.home_team,34),away=clean(f?.away_team,34);
  if(!home||!away)return [];
  const confirmed=type!=='preview'&&['FT','FINISHED','AET'].includes(f.status)&&
   ['espn','football-data'].includes(f.final_result_provider)&&Number.isFinite(Date.parse(f.final_result_verified_at||''))&&verifiedScore(f.home_score)&&verifiedScore(f.away_score);
  return [home+(confirmed?' '+f.home_score+' – '+f.away_score+' ':' vs ')+away];
 });
 if(!lines.length&&clean(data.team_1_name,40)&&clean(data.team_2_name,40))lines.push(clean(data.team_1_name,40)+' vs '+clean(data.team_2_name,40));
 return {type,...THEMES[type],title,lines,category:clean(data.category,36)||'Football',altText:'Original Factsport football illustration for '+title};
}
/** @param {string} eventType @param {any} fact */
export function matchArtworkSpec(eventType,fact={}){
 const type=EVENT_TYPES[eventType]|| (eventType==='live'?'live':null);
 if(!type)return null;
 const home=clean(fact.home_team,42),away=clean(fact.away_team,42);
 if(!home||!away)return null;
 // Do not turn missing scores into zero, or infer a shootout winner.
 const score=verifiedScore(fact.home_score)&&verifiedScore(fact.away_score)&&!['lineups','kickoff'].includes(type)?fact.home_score+' – '+fact.away_score:null;
 const g=fact.goalArtwork;
 const goal=type==='goal'&&g&&(g.side==='home'||g.side==='away')?{side:g.side==='home'?/** @type {const} */ ('home'):/** @type {const} */ ('away'),player:clean(g.player,70),time:clean(g.time,20),ownGoal:g.ownGoal===true}:null;
 const lineup=type==='lineups'?(fact.lineupArtwork?lineupArtworkFromSnapshot(fact.lineupArtwork):lineupArtworkSnapshot(fact.lineups)):null;
 return {type,...THEMES[type],title:home+' vs '+away,lines:score?[score]:[],category:clean(fact.league,40)||'Football',altText:'Original Factsport match illustration: '+home+' vs '+away+(score?', '+score:''),...(lineup?{lineup:{home:{...lineup.home,team:home},away:{...lineup.away,team:away}}}:{}),...(goal?{goal}:{})};
}
/** @param {unknown} expected @param {unknown} raw */
export function decodeDispatchMedia(expected,raw){
 const count=typeof expected==='number'?expected:typeof expected==='string'&&/^\d+$/.test(expected)?Number(expected):NaN;
 let items;
 try{items=typeof raw==='string'?JSON.parse(raw):raw;}catch{return null;}
 if(!Number.isSafeInteger(count)||count<0||count>4||!Array.isArray(items)||items.length!==count||items.some(a=>!a||typeof a.id!=='string'||typeof a.url!=='string'))return null;
 return items;
}
