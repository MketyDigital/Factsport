// Read-only production acceptance: no protected endpoints, writes, or provider posting.
import fs from 'node:fs';
import {COMPETITION_STATISTICS} from './lib/media/competition-statistics.mjs';
import {approvedCrestSource} from './lib/media/team-crest-source.mjs';
import {selectLeagueHomeMatches} from './lib/media/home-league-matches.mjs';
import {summarizeRecordedCompetition} from './lib/media/tournament-explorer.mjs';
const [evidencePath,seedPath,out]=process.argv.slice(2);
const evidence=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
const seed=JSON.parse(fs.readFileSync(seedPath,'utf8'));
if(evidence.summary?.standingsCandidates!==80||evidence.summary?.historyMatches!==31||seed.competitions?.length!==29)throw Error('Unexpected evidence receipt');
const base='https://factsport.com',wait=ms=>new Promise(r=>setTimeout(r,ms)),now=new Date();
const receipt={time:now.toISOString(),competitions:[],home:[],standings:[],history:[],errors:[]};
const save=()=>fs.writeFileSync(out,JSON.stringify(receipt,null,2));
let last=0;
async function get(path,type='json'){
 for(let i=0;i<3;i++){
  await wait(Math.max(0,last+1200-Date.now()));last=Date.now();
  try{
   const r=await fetch(base+path,{redirect:'manual',signal:AbortSignal.timeout(25000)});
   if(r.status===429||r.status>=500){await r.body?.cancel();if(i<2){await wait(4000*(i+1));continue;}return {http:r.status};}
   if(type==='image'){const mime=r.headers.get('content-type')||'',location=r.headers.get('location');await r.body?.cancel();return {http:r.status,served:r.ok&&mime.startsWith('image/'),location};}
   if(!r.ok){await r.body?.cancel();return {http:r.status};}
   const text=await r.text();if(text.length>10000000)return {http:r.status,error:'body_limit'};
   return {http:r.status,data:type==='json'?JSON.parse(text):text};
  }catch{if(i<2)await wait(4000*(i+1));}
 }
 return {http:null,error:'transport_or_shape'};
}
const q=encodeURIComponent;
const codes=new Map(seed.competitions.map(c=>[c.code,c]));
const images=new Map();
async function image(src){
 if(!approvedCrestSource(src))return {state:src?'other_source':'missing'};
 if(images.has(src))return images.get(src);
 const r=await get('/api/logos/crest?src='+q(src),'image');
 const result={state:r.served?'served':r.http===302&&r.location===src?'approved_redirect':'unavailable',http:r.http};
 images.set(src,result);return result;
}
for(const [code,[league]] of Object.entries(COMPETITION_STATISTICS)){
 const s=codes.get(code);
 const result={code,league,seedEdition:s?.season??null};
 const r=await get('/api/competitions/matches?league='+q(league));
 result.fixturesHttp=r.http;
 if(Array.isArray(r.data)){
  const rows=r.data,editions=[...new Set(rows.map(x=>x.season).filter(x=>typeof x==='string'&&/^\d{4}$/.test(x)))];
  result.recorded=rows.length;result.editions=editions;result.missingCrestSlots=rows.reduce((a,m)=>a+Number(!m.home_logo)+Number(!m.away_logo),0);
  result.stages=[...new Set(rows.map(m=>m.stage).filter(Boolean))];
  result.grouped=rows.filter(m=>m.match_group).length;
  result.editionSummaries=editions.map(e=>({edition:e,...summarizeRecordedCompetition(rows,e,now.getTime())}));
 }
 const p=await get('/tournaments/'+q(league)+(s?'?edition='+q(s.season):''),'html');
 result.pageHttp=p.http;result.editionOverview=typeof p.data==='string'&&p.data.includes('competition-statistics-title');
 result.statisticsUnavailable=typeof p.data==='string'&&/Competition matches temporarily unavailable|Competition data temporarily unavailable/i.test(p.data);
 if(s){
  for(const stat of ['goals','assists']){
   const a=await get('/api/standings/leaders?league='+code+'&stat='+stat+'&edition='+s.season);
   const b=await get('/api/cache/leaders?league='+code+'&type='+stat+'&edition='+s.season);
   result[stat]={http:a.http,rows:Array.isArray(a.data)?a.data.length:null,seasonCorrect:Array.isArray(a.data)&&a.data.length>0&&a.data.every(x=>String(x.season)===s.season&&x.value>0),cacheHttp:b.http,cacheRows:Array.isArray(b.data)?b.data.length:null};
  }
 }
 receipt.competitions.push(result);console.log(JSON.stringify({competition:result}));save();
}
for(const league of ['Premier League','La Liga','Bundesliga','Serie A','Champions League']){
 const [past,next,page]=await Promise.all([]).then(async()=>[await get('/api/matches?league='+q(league)+'&type=results&cursor='+q(now.toISOString())),await get('/api/matches?league='+q(league)+'&type=fixtures&cursor='+q(now.toISOString())),await get('/?league='+q(league),'html')]);
 const rows=[...(Array.isArray(past.data)?past.data:[]),...(Array.isArray(next.data)?next.data:[])];
 const selected=selectLeagueHomeMatches(rows,league,now);
 const html=typeof page.data==='string'?page.data:'';
 const item={league,resultsHttp:past.http,fixturesHttp:next.http,results:Array.isArray(past.data)?past.data.length:null,fixtures:Array.isArray(next.data)?next.data.length:null,selectionMode:selected.mode,selectionCount:selected.rows.length,pageHttp:page.http,tabMarkup:html.includes(league+' match center'),renderedMatchLinks:selected.rows.filter(m=>html.includes('/match/'+m.id)).length,serverPayloadIds:selected.rows.filter(m=>html.includes(m.id)).length,emptyMessage:html.includes('No fixtures available right now')};
 receipt.home.push(item);console.log(JSON.stringify({homepage:item}));save();
}
const candidates=evidence.standings.filter(c=>c.state==='verified_candidate');
for(const code of new Set(candidates.map(x=>x.code))){
 const r=await get('/api/cache/standings?league='+q(code));
 for(const c of candidates.filter(x=>x.code===code)){
  const matches=Array.isArray(r.data)?r.data.filter(x=>String(x.team_id)===String(c.teamId)&&String(x.season)===String(c.season)&&String(x.match_group)===String(c.group)&&x.team_name===c.team):[];
  const actual=matches.length===1?matches[0].team_crest:null;
  const i=matches.length===1?await image(actual):{state:'identity_not_current'};
  receipt.standings.push({code,team:c.team,matched:matches.length===1,exact:actual===c.crest,actual:actual??null,image:i,tableHttp:r.http});
 }
 save();
}
for(const h of evidence.history.filter(x=>x.meetings?.length)){
 const r=await get('/match/'+q(h.id),'html');
 const html=typeof r.data==='string'?r.data:'';
 const heading=html.match(/H2H\s*\(LAST\s*(?:<!--\s*-->)?\s*(\d+)\s*(?:<!--\s*-->)?\s*MEETINGS\)/i);
 const item={id:h.id,league:h.league,home:h.home,away:h.away,verifiedEvidenceMeetings:h.meetings.length,pageHttp:r.http,headingCount:heading?Number(heading[1]):null,h2hRegion:html.includes('h2h-heading'),providerIdsInMarkup:h.meetings.filter(m=>m.espn_id&&html.includes(String(m.espn_id))).length};
 receipt.history.push(item);console.log(JSON.stringify({history:item}));save();
}
receipt.summary={competitions:receipt.competitions.length,fixtureRoutesOk:receipt.competitions.filter(c=>c.fixturesHttp===200).length,tournamentPagesOk:receipt.competitions.filter(c=>c.pageHttp===200).length,tournamentOverviewMarkup:receipt.competitions.filter(c=>c.editionOverview).length,leaderboardsSeasonCorrect:receipt.competitions.reduce((n,c)=>n+Number(c.goals?.seasonCorrect===true)+Number(c.assists?.seasonCorrect===true),0),homeTabs:receipt.home.length,homeTabsWithApiData:receipt.home.filter(c=>c.selectionCount>0).length,standingsIdentities:receipt.standings.filter(c=>c.matched).length,exactCrests:receipt.standings.filter(c=>c.exact).length,crestImagesServed:receipt.standings.filter(c=>c.image.state==='served').length,crestApprovedRedirects:receipt.standings.filter(c=>c.image.state==='approved_redirect').length,crestMissing:receipt.standings.filter(c=>c.image.state==='missing').length,crestUnavailable:receipt.standings.filter(c=>c.image.state==='unavailable').length,historicalPairs:receipt.history.length,historicalPagesOk:receipt.history.filter(c=>c.pageHttp===200).length};
save();console.log(JSON.stringify({summary:receipt.summary}));
