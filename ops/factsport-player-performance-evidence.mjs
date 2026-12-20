// Read-only evidence for individual player match statistics. No credentials.
import fs from 'node:fs';
import {summaryCrestEvidence} from './lib/ingestion/factsport-espn-crest-repair.mjs';
const output=process.argv[2];
if(!output)throw Error('receipt path required');
const leagues=['Premier League','La Liga','Bundesliga','Serie A','Ligue 1','Champions League','Europa League','Eredivisie'];
const receipt={generatedAt:new Date().toISOString(),competitions:[],readOnly:true};
const save=()=>fs.writeFileSync(output,JSON.stringify(receipt,null,2));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const id=v=>/^\d{1,24}$/.test(String(v??''))?String(v):null;
const arr=v=>Array.isArray(v)?v:[];
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const label=v=>typeof v==='string'&&v.length<=100&&/^[a-zA-Z0-9 _%()./-]+$/.test(v)?v:null;
const keys=v=>Object.keys(obj(v)).filter(k=>label(k)&&!/secret|token|password|cookie|email|auth/i.test(k)).slice(0,60);
function shape(v,depth=0){
 if(v==null)return null;
 if(depth>4)return typeof v;
 if(Array.isArray(v))return {length:v.length,first:v.length?shape(v[0],depth+1):null};
 if(typeof v==='object')return Object.fromEntries(keys(v).map(k=>[k,shape(v[k],depth+1)]));
 return typeof v;
}
function statFields(v){
 return arr(v).slice(0,60).map(s=>({name:label(s?.name),label:label(s?.label),displayName:label(s?.displayName),abbreviation:label(s?.abbreviation),valueType:typeof s?.value,displayValueType:typeof s?.displayValue,numericValue:typeof s?.value==='number'&&Number.isFinite(s.value)?s.value:null})).filter(s=>s.name||s.label||s.displayName||s.abbreviation);
}
const next={};
async function read(origin,path){
 const base=origin==='public'?'https://factsport.com':'https://site.api.espn.com';
 const url=new URL(path,base);
 if(url.origin!==base||url.username||url.password||url.hash)throw Error('origin');
 if(next[origin])await pause(Math.max(0,next[origin]-Date.now()));
 next[origin]=Date.now()+(origin==='public'?2500:1000);
 try{
  const r=await fetch(url,{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();if(r.status===429)next[origin]=Date.now()+60000;return {status:r.status};}
  if(Number(r.headers.get('content-length')||0)>5000000){await r.body?.cancel();return {status:r.status,error:'size'};}
  const raw=await r.text();
  if(raw.length>5000000)return {status:r.status,error:'size'};
  return {status:r.status,data:JSON.parse(raw)};
 }catch{return {status:null,error:'transport_or_json'};}
}
function examine(raw,fixture){
 if(!summaryCrestEvidence(fixture,raw))return {identityVerified:false};
 const comp=raw.header.competitions[0];
 const status=comp.status?.type;
 if(status?.completed!==true||!['STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_END_OF_EXTRATIME','STATUS_FINAL_PEN','STATUS_FINAL_PENALTIES'].includes(status?.name))return {identityVerified:true,completed:false};
 const teamIds=comp.competitors.map(c=>id(c.team?.id));
 const sources=[];
 for(const [path,groups] of [['rosters',raw.rosters],['boxscore.rosters',raw.boxscore?.rosters],['boxscore.players',raw.boxscore?.players],['boxscore.teams',raw.boxscore?.teams]]){
  for(const group of arr(groups).slice(0,8)){
   const tid=id(group?.team?.id);
   if(!tid||!teamIds.includes(tid))continue;
   const lists=[['athletes',group.athletes],['roster',group.roster],...arr(group.statistics).slice(0,12).map((s,i)=>['statistics.'+i+'.athletes',s?.athletes])];
   for(const [location,players] of lists){
    if(!Array.isArray(players)||!players.length||players.length>50)continue;
    const ids=players.map(p=>id(p?.athlete?.id));
    const unique=ids.every(Boolean)&&new Set(ids).size===ids.length;
    const withStats=players.filter(p=>arr(p?.stats).length||arr(p?.statistics).length||keys(p?.stats).length||keys(p?.statistics).length);
    const specimen=withStats[0]||players[0];
    const stats=specimen?.stats??specimen?.statistics;
    const category=location.startsWith('statistics.')?group.statistics[Number(location.split('.')[1])]:null;
    sources.push({path:path+'.'+location,teamId:tid,players:players.length,uniqueAthleteIds:unique,starterFlags:players.filter(p=>typeof p?.starter==='boolean').length,playersWithStats:withStats.length,athleteKeys:keys(specimen?.athlete),rowKeys:keys(specimen),statsShape:shape(stats),statFields:statFields(stats),categoryKeys:keys(category),categoryNames:arr(category?.names).map(label).filter(Boolean).slice(0,60),categoryLabels:arr(category?.labels).map(label).filter(Boolean).slice(0,60),categoryKeysList:arr(category?.keys).map(label).filter(Boolean).slice(0,60)});
   }
  }
 }
 return {identityVerified:true,completed:true,season:raw.header?.season?.year??null,sources};
}
for(const league of leagues){
 const r=await read('public','/api/matches?'+new URLSearchParams({league,type:'results',cursor:new Date().toISOString()}));
 const item={league,status:r.status,fixtures:[]};
 const fixtures=arr(r.data).filter(x=>id(x?.espn_id)&&['FT','FINISHED','AET','PEN'].includes(String(x.status).toUpperCase())).slice(0,2);
 for(const f of fixtures){
  const provider=await read('espn','/apis/site/v2/sports/soccer/all/summary?event='+id(f.espn_id));
  const evidence=provider.data?examine(provider.data,f):{identityVerified:false};
  item.fixtures.push({matchId:f.id,espnId:id(f.espn_id),status:provider.status,...evidence});
 }
 receipt.competitions.push(item);save();
 console.log(JSON.stringify({league,http:item.status,samples:item.fixtures.map(f=>({identityVerified:f.identityVerified,completed:f.completed,sources:f.sources?.map(s=>({path:s.path,players:s.players,uniqueAthleteIds:s.uniqueAthleteIds,playersWithStats:s.playersWithStats,statFields:s.statFields.map(x=>x.name||x.label||x.displayName)}))}))}));
}
const fixtures=receipt.competitions.flatMap(x=>x.fixtures);
receipt.summary={competitions:leagues.length,linkedSamples:fixtures.length,verifiedCompleted:fixtures.filter(x=>x.identityVerified&&x.completed).length,withIdentifiedPlayerStats:fixtures.filter(x=>x.identityVerified&&x.completed&&x.sources?.some(s=>s.uniqueAthleteIds&&s.playersWithStats>0)).length};
save();console.log(JSON.stringify(receipt.summary));
