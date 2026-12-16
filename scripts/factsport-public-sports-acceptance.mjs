// Public, read-only coverage receipt. No privileged bypass, no writes.
import fs from 'node:fs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {approvedCrestSource,teamCrestUrl} from '../lib/media/team-crest-source.mjs';
import {reviewedCupCrestUrl} from '../lib/ingestion/factsport-reviewed-cup-crests.mjs';
const base='https://factsport.com';
const now=new Date(),end=new Date(now.getTime()+35*86400000);
const standings=['PL','PD','BL1','SA','FL1','CL','PPL','DED','ELC','BSA'];
const report={from:now.toISOString(),to:end.toISOString(),fixtures:[],standings:[],h2h:[],errors:[]};
const urls=new Map(),samples=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const deadline=Date.now()+30*60*1000;
let nextPublic=0;
async function pacedFetch(url,options={}){
 const target=new URL(url,base);
 for(let attempt=0;attempt<3;attempt++){
  if(Date.now()>=deadline)throw Error('audit deadline');
  if(target.origin===base){await sleep(Math.max(0,nextPublic-Date.now()));nextPublic=Date.now()+2500;}
  const r=await fetch(target,{...options,signal:AbortSignal.timeout(25000)});
  if(r.status!==429)return r;
  const header=r.headers.get('retry-after');
  const parsed=header&&(/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-Date.now());
  const delay=Math.max(60000,Number.isFinite(parsed)?parsed:0);
  await r.body?.cancel();
  if(attempt===2||Date.now()+delay>=deadline)throw Error('HTTP 429 rate limited');
  if(target.origin===base)nextPublic=Math.max(nextPublic,Date.now()+delay);
  else await sleep(delay);
 }
}
async function get(path){
 const r=await pacedFetch(path,{cache:'no-store'});
 if(!r.ok){const status=r.status;await r.body?.cancel();throw Error('HTTP '+status);}
 return r;
}
function collect(crest,team,league,section){
 const path=teamCrestUrl(crest);
 if(!path)return {team,league,section,available:false,reason:'missing'};
 if(!approvedCrestSource(crest)&&!reviewedCupCrestUrl(crest)&&!path.startsWith('/'))return {team,league,section,available:false,reason:'unreviewed_source'};
 if(!urls.has(path))urls.set(path,null);
 return {team,league,section,available:true,path};
}
for(const league of Object.keys(FACTSPORT_ESPN_SOCCER_COMPETITIONS)){
 try{
  let cursor=now.toISOString(),cursorId='',matches=[],complete=false;
  for(let page=0;page<20;page++){
   const q=new URLSearchParams({league,type:'fixtures',cursor});if(cursorId)q.set('cursorId',cursorId);
   const rows=await (await get('/api/matches?'+q)).json();
   if(!Array.isArray(rows))throw Error('invalid fixture response');
   matches.push(...rows.filter(m=>Date.parse(m.match_date)<=end.getTime()));
   const last=rows.at(-1);
   if(rows.length<15||!last||Date.parse(last.match_date)>end.getTime()){complete=true;break;}
   if(last.id===cursorId)throw Error('nonadvancing cursor');
   cursor=new Date(last.match_date).toISOString();cursorId=last.id;
  }
  const slots=matches.flatMap(m=>['home','away'].map(side=>collect(m[side+'_logo'],m[side+'_team'],league,'fixture')));
  report.fixtures.push({league,complete,matches:matches.length,slots});
  if(matches.length&&['Premier League','La Liga','Bundesliga','Serie A','Ligue 1','Champions League','Carabao Cup','Copa del Rey','Coppa Italia'].includes(league))samples.push(...matches.slice(0,2));
 }catch(e){report.errors.push({section:'fixtures',league,error:String(e.message||e)});}
}
for(const code of standings){
 try{
  const rows=await (await get('/api/cache/standings?league='+code)).json();
  if(!Array.isArray(rows)||!rows.length)throw Error('empty or invalid table');
  report.standings.push({code,rows:rows.length,slots:rows.map(r=>collect(r.team_crest,r.team_name,r.league_name,'standings'))});
 }catch(e){report.errors.push({section:'standings',code,error:String(e.message||e)});}
}
const entries=[...urls.keys()];
for(const path of entries){
 try{
  let r=await pacedFetch(path,{redirect:'manual'});
  if([301,302,303,307,308].includes(r.status)){
   const target=approvedCrestSource(r.headers.get('location'))||reviewedCupCrestUrl(r.headers.get('location'));
   await r.body?.cancel();if(!target){urls.set(path,{state:'broken',reason:'unapproved_redirect'});continue;}
   r=await pacedFetch(target,{redirect:'manual'});
  }
  const mime=r.headers.get('content-type')||'';
  const state=r.ok&&/^image\/(png|jpeg|svg\+xml|webp)(?:;|$)/i.test(mime)?'working':r.status===404||r.status===410||r.ok?'broken':'unverified';
  urls.set(path,{state,reason:'HTTP '+r.status});
  await r.body?.cancel();
 }catch(e){urls.set(path,{state:'unverified',reason:String(e.message||e)});}
}
for(const group of [...report.fixtures,...report.standings])for(const slot of group.slots)if(slot.available){const check=urls.get(slot.path);slot.imageState=check?.state||'unverified';slot.imageReason=check?.reason||'not_checked';slot.imageWorks=slot.imageState==='working';}
for(const m of samples){
 try{
  if(!/^[a-f0-9-]{36}$/i.test(m.id))continue;
  const html=await (await get('/match/'+m.id)).text();
  const state=/id=["']h2h-heading["']/.test(html)?'available':html.includes('Head-to-head history is unavailable.')?'unavailable':'unconfirmed';
  report.h2h.push({id:m.id,league:m.league,home:m.home_team,away:m.away_team,state});
 }catch(e){report.h2h.push({id:m.id,league:m.league,home:m.home_team,away:m.away_team,state:'read_failed'});}
}
const totals=groups=>{const slots=groups.flatMap(g=>g.slots);return {positions:slots.length,missing:slots.filter(s=>!s.available).length,broken:slots.filter(s=>s.available&&s.imageState==='broken').length,unverified:slots.filter(s=>s.available&&s.imageState==='unverified').length};};
report.summary={fixtures:totals(report.fixtures),standings:totals(report.standings),incompleteCompetitions:report.fixtures.filter(g=>!g.complete).map(g=>g.league),h2h:{samples:report.h2h.length,available:report.h2h.filter(h=>h.state==='available').length,unavailable:report.h2h.filter(h=>h.state==='unavailable').length,unconfirmed:report.h2h.filter(h=>!['available','unavailable'].includes(h.state)).length},errors:report.errors.length};
fs.writeFileSync(process.argv[2]||'sports-coverage.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report.summary));
for(const g of [...report.fixtures,...report.standings]){
 const missing=g.slots.filter(s=>!s.available||s.imageState==='broken').map(s=>s.team);
 if(missing.length)console.log(JSON.stringify({league:g.league||g.code,missing:[...new Set(missing)]}));
}
if(report.summary.errors||report.summary.incompleteCompetitions.length||!report.summary.fixtures.positions||!report.summary.standings.positions||report.summary.fixtures.missing||report.summary.fixtures.broken||report.summary.fixtures.unverified||report.summary.standings.missing||report.summary.standings.broken||report.summary.standings.unverified||!report.summary.h2h.available||report.summary.h2h.unavailable||report.summary.h2h.unconfirmed)process.exitCode=1;
