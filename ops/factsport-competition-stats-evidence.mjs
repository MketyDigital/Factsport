// M431 read-only competition statistics capability evidence.
// No writes, provider subscription changes, private data, or credentials in receipts.
import fs from 'node:fs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS as espn} from './lib/ingestion/factsport-espn-reconciliation.mjs';
import {FACTSPORT_COMPETITIONS as standingsCodes,normalizeFootballDataScorers} from './lib/ingestion/factsport-competition.mjs';
import {summaryCrestEvidence} from './lib/ingestion/factsport-espn-crest-repair.mjs';
const out=process.argv[2];
if(!out)throw Error('receipt path required');
const publicCodes={...Object.fromEntries(Object.entries(standingsCodes).map(([code,name])=>[name,code])), 'World Cup':'WC','Euros':'EC','Copa America':'CLI','AFCON':'AFCON'};
const key=process.env.FACTSPORT_FOOTBALL_DATA_KEY||'';
const origins={public:'https://factsport.com',espn:'https://site.api.espn.com',fd:'https://api.football-data.org'};
const spacing={public:2500,espn:850,fd:8000},next={public:0,espn:0,fd:0};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const receipt={generatedAt:new Date().toISOString(),footballDataConfigured:!!key,competitions:[]};
const save=()=>fs.writeFileSync(out,JSON.stringify(receipt,null,2));
async function read(origin,path){
 const url=new URL(path,origins[origin]);
 if(url.origin!==origins[origin]||url.username||url.password||url.hash)throw Error('origin');
 if(origin==='fd'&&!key)return {status:null,error:'not_configured'};
 for(let attempt=0;attempt<2;attempt++){
  await delay(Math.max(0,next[origin]-Date.now()));
  next[origin]=Date.now()+spacing[origin];
  try{
   const res=await fetch(url,{headers:origin==='fd'?{'X-Auth-Token':key,Accept:'application/json'}:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)});
   if(res.status===429){
    const raw=res.headers.get('retry-after')||'';
    const sec=/^\d+$/.test(raw)?Number(raw):60;
    next[origin]=Date.now()+Math.max(60000,sec*1000);
    await res.body?.cancel();
    if(attempt===0&&sec<=120)continue;
    return {status:429,error:'rate_limited'};
   }
   if(!res.ok){await res.body?.cancel();return {status:res.status,error:'http'};}
   if(Number(res.headers.get('content-length')||0)>4000000){await res.body?.cancel();return {status:res.status,error:'size'};}
   const raw=await res.text();
   if(raw.length>4000000)return {status:res.status,error:'size'};
   return {status:res.status,data:JSON.parse(raw)};
  }catch(e){if(attempt===0)continue;return {status:null,error:'transport_or_json'};}
 }
 return {status:null,error:'unavailable'};
}
// Shape evidence only: bounded keys and array lengths. A minimal first-item
// specimen exposes statistic identifiers/season labels/field types, not bulk data.
function shape(x,depth=0){
 if(x==null)return null;
 if(depth>8)return typeof x;
 if(Array.isArray(x))return {length:x.length,first:x.length?shape(x[0],depth+1):null};
 if(typeof x==='object'){
  const result={};
  for(const k of Object.keys(x).slice(0,30)){
   if(/token|secret|password|credential|authorization|cookie/i.test(k))continue;
   const v=x[k];
   if(typeof v==='string'){
    result[k]=/^(name|displayName|shortDisplayName|abbreviation|type|id|year|season|startDate|endDate|slug|description|displayValue|value|label|category|code)$/i.test(k)?v.slice(0,120):'string';
   }else result[k]=shape(v,depth+1);
  }
  return result;
 }
 return typeof x==='number'||typeof x==='boolean'?x:typeof x;
}
function categories(data){
 const result=[];
 function visit(x,path,depth){
  if(!x||typeof x!=='object'||depth>8||result.length>=100)return;
  if(Array.isArray(x)){
   for(const [i,v] of x.slice(0,20).entries())visit(v,path+'['+i+']',depth+1);
   return;
  }
  if(Array.isArray(x.leaders)||Array.isArray(x.athletes)||Array.isArray(x.entries)){
   result.push({path,name:x.name??null,displayName:x.displayName??null,abbreviation:x.abbreviation??null,leaders:Array.isArray(x.leaders)?x.leaders.length:null,athletes:Array.isArray(x.athletes)?x.athletes.length:null,entries:Array.isArray(x.entries)?x.entries.length:null});
  }
  for(const k of ['stats','statistics','categories','leaders','athletes','entries','splits','groups','results','items','leagues','sports'])if(x[k])visit(x[k],path+'.'+k,depth+1);
 }
 visit(data,'$',0);return result;
}
const summarize=(r)=>({status:r.status,error:r.error??null});
const positive=(rows,field)=>Array.isArray(rows)?rows.filter(r=>typeof r?.[field]==='number'&&r[field]>0).length:null;
for(const [league,slug] of Object.entries(espn)){
 const code=publicCodes[league]||null;
 const item={league,slug,code,public:{},providers:{},matchSample:null};
 if(code){
  for(const stat of ['goals','assists']){
   const a=await read('public','/api/standings/leaders?league='+encodeURIComponent(code)+'&stat='+stat);
   const b=await read('public','/api/cache/leaders?league='+encodeURIComponent(code)+'&type='+stat);
   item.public[stat]={page:{...summarize(a),rows:Array.isArray(a.data)?a.data.length:null,positive:positive(a.data,'value')},cache:{...summarize(b),rows:Array.isArray(b.data)?b.data.length:null,positive:positive(b.data,stat)}};
  }
 }
 const e=await read('espn','/apis/site/v2/sports/soccer/'+slug+'/statistics');
 item.providers.espn={...summarize(e),categories:categories(e.data),shape:shape(e.data)};
 if(code&&Object.hasOwn(standingsCodes,code)){
  const f=await read('fd','/v4/competitions/'+code+'/scorers?limit=100');
  const normalized=f.data?normalizeFootballDataScorers(f.data,code):null;
  item.providers.footballData={...summarize(f),season:normalized?.season??null,rows:normalized?.rows.length??null,positiveGoals:positive(normalized?.rows,'goals'),positiveAssists:positive(normalized?.rows,'assists'),unknownAssists:normalized?.rows.filter(x=>x.assists===null).length??null,shape:shape(f.data)};
 }
 // One recent finished, ESPN-linked match per competition where available.
 const q=new URLSearchParams({league,type:'results',cursor:new Date().toISOString()});
 const m=await read('public','/api/matches?'+q);
 const row=Array.isArray(m.data)?m.data.find(x=>/^\d{1,24}$/.test(String(x.espn_id||''))):null;
 item.matchSample={...summarize(m),recentRows:Array.isArray(m.data)?m.data.length:null,linkedSample:!!row};
 if(row){
  const d=await read('espn','/apis/site/v2/sports/soccer/all/summary?event='+row.espn_id);
  const identity=!!summaryCrestEvidence(row,d.data);
  const box=identity&&Array.isArray(d.data?.boxscore?.teams)?d.data.boxscore.teams:[];
  const fields=[...new Set(box.flatMap(t=>(Array.isArray(t.statistics)?t.statistics:[]).map(s=>s.name||s.label||s.displayName).filter(x=>typeof x==='string')))];
  Object.assign(item.matchSample,{provider:summarize(d),identityVerified:identity,teamStats:fields,hasLineups:identity&&Array.isArray(d.data?.rosters)&&d.data.rosters.length>0,hasEvents:identity&&Array.isArray(d.data?.keyEvents)&&d.data.keyEvents.length>0,hasOfficials:identity&&Array.isArray(d.data?.gameInfo?.officials)&&d.data.gameInfo.officials.length>0});
 }
 receipt.competitions.push(item);save();
 console.log(JSON.stringify({league,code,public:item.public,espn:{status:e.status,categories:item.providers.espn.categories.map(x=>({name:x.name,displayName:x.displayName,leaders:x.leaders,athletes:x.athletes,entries:x.entries}))},footballData:item.providers.footballData?{status:item.providers.footballData.status,rows:item.providers.footballData.rows,positiveAssists:item.providers.footballData.positiveAssists}:null,matchSample:item.matchSample}));
}
receipt.summary={competitions:receipt.competitions.length,espnSuccessful:receipt.competitions.filter(x=>x.providers.espn.status===200).length,footballDataSuccessful:receipt.competitions.filter(x=>x.providers.footballData?.status===200).length,publicGoalsAvailable:receipt.competitions.filter(x=>x.public.goals?.page.positive>0).length,publicAssistsAvailable:receipt.competitions.filter(x=>x.public.assists?.page.positive>0).length,verifiedMatchSamples:receipt.competitions.filter(x=>x.matchSample.identityVerified).length,matchSamplesWithStats:receipt.competitions.filter(x=>x.matchSample.teamStats?.length>0).length};save();console.log(JSON.stringify({summary:receipt.summary}));
