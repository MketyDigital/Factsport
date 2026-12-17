// Read-only diagnosis of verified historical coverage, not result imports.
import fs from 'node:fs';
import {readCrestProvider} from '../lib/ingestion/factsport-espn-crest-repair.mjs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS,normalizeEspnScoreboardEvent,linkedEspnIdentityMatches} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {normalizeEspnEditorialSupplement,discoverEspnMeetingCandidates,verifyEspnHistoricalMeeting} from '../lib/media/espn-editorial-supplement.mjs';
const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(!input.ok||input.writes!==0||!Array.isArray(input.samples)||input.samples.length>24)throw Error('Invalid history diagnostic receipt');
const report=[];
const delay=()=>new Promise(r=>setTimeout(r,350));
for(const s of input.samples){
 const f={...s.fixture,match_date:new Date(s.fixture.match_date).toISOString(),espn_id:String(s.fixture.espn_id||'')};
 const out={id:f.id,league:f.league,home:f.home_team,away:f.away_team,canonicalRecorded:s.recorded,canonicalCompleted:s.completed,provenance:s.provenance,linked:!!f.espn_id};
 if(!/^\d{1,24}$/.test(f.espn_id)){report.push({...out,reason:'no_linked_event'});continue;}
 const url=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');url.searchParams.set('event',f.espn_id);
 await delay();const r=await readCrestProvider(url);
 if(!r.data){report.push({...out,reason:r.error||'provider_unavailable'});continue;}
 const raw=r.data,h=raw.headToHead;
 const games=(Array.isArray(h)?h.map(g=>g?.games):[h?.games]).flatMap(g=>Array.isArray(g)?g:[]);
 const summary=normalizeEspnEditorialSupplement(raw,f);
 const comp=raw.header?.competitions?.[0];
 const candidates=discoverEspnMeetingCandidates(raw,f);
 const result={...out,normalized:!!summary,headerStatus:comp?.status?.type?.name||null,providerHome:comp?.competitors?.find(c=>c.homeAway==='home')?.team?.displayName||null,providerAway:comp?.competitors?.find(c=>c.homeAway==='away')?.team?.displayName||null,historyShape:Array.isArray(h)?'array':typeof h,listed:games.length,exampleFields:Object.keys(games[0]||{}),homeFields:Object.keys(games[0]?.homeTeam||{}),normalizedMeetings:summary?.historicalRows.length||0,candidates:candidates.length,verified:0,errors:[]};
 for(const c of candidates.slice(0,5)){
  const u=new URL(url);u.searchParams.set('event',c.id);await delay();const x=await readCrestProvider(u);
  if(verifyEspnHistoricalMeeting(x.data,c))result.verified++;else result.errors.push({id:c.id,error:x.error||'identity_or_status',status:x.data?.header?.competitions?.[0]?.status?.type?.name||null});
 }
 report.push(result);
}
fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
