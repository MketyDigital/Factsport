// Run only in the trusted repair workflow. Provider data is scoped to the
// authenticated dry-run's unresolved fixture identities; never guess a team ID.
import fs from 'node:fs';
import {withReviewedCupCrests} from '../lib/ingestion/factsport-reviewed-cup-crests.mjs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {linkedCrestEvidence,summaryCrestEvidence,readCrestProvider,verifiedCrest} from '../lib/ingestion/factsport-espn-crest-repair.mjs';
const [input,output]=process.argv.slice(2);
const preview=JSON.parse(fs.readFileSync(input,'utf8'));
if(!preview.ok||!preview.dryRun||!Array.isArray(preview.remaining)||preview.remaining.length>60)throw Error('Invalid dry-run receipt');
const entries=[],cache=new Map(),days=new Map(),errors={};
const count=k=>errors[k]=(errors[k]||0)+1;
for(const f of preview.remaining){
 const id=String(f.espn_id||'');
 if(!/^\d{1,24}$/.test(id)||!Object.hasOwn(FACTSPORT_ESPN_SOCCER_COMPETITIONS,f.league))continue;
 const day=new Date(f.match_date).toISOString().slice(0,10).replaceAll('-','');
 const key=f.league+':'+day;
 if(!days.has(key)){
  const u=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/'+FACTSPORT_ESPN_SOCCER_COMPETITIONS[f.league]+'/scoreboard');
  u.searchParams.set('dates',day);u.searchParams.set('limit','100');
  const r=await readCrestProvider(u);
  if(r.error)count('scoreboard_'+r.error);
  days.set(key,Array.isArray(r.data?.events)&&r.data.events.length<100?r.data.events:[]);
 }
 const matches=days.get(key).filter(e=>String(e.id)===id);
 let event=matches.length===1?matches[0]:null,summary=null;
 let evidence=linkedCrestEvidence(f,event);
 if(!evidence||!evidence.home.length||!evidence.away.length){
  const u=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
  u.searchParams.set('event',id);
  const r=await readCrestProvider(u);
  if(r.error)count('summary_'+r.error);
  const extra=summaryCrestEvidence(f,r.data);
  if(extra){event=null;summary={header:r.data.header};evidence=extra;}
 }
 if(!evidence){count('identity_unresolved');continue;}
 // Pass only identity/crest fields, not full provider response bodies.
 if(event)event={id:event.id,date:event.date,competitions:[{competitors:event.competitions[0].competitors.map(c=>({homeAway:c.homeAway,team:{id:c.team?.id,displayName:c.team?.displayName,logo:c.team?.logo,logos:c.team?.logos}}))}]};
 if(summary)summary={header:{id:summary.header.id,competitions:[{id:summary.header.competitions[0].id,date:summary.header.competitions[0].date,competitors:summary.header.competitions[0].competitors.map(c=>({homeAway:c.homeAway,team:{id:c.team?.id,displayName:c.team?.displayName,shortDisplayName:c.team?.shortDisplayName,name:c.team?.name,shortName:c.team?.shortName,logo:c.team?.logo,logos:c.team?.logos}}))}]}};
 evidence=withReviewedCupCrests(f,evidence);
 if(f.missingHome)await verifiedCrest(evidence.home,cache);
 if(f.missingAway)await verifiedCrest(evidence.away,cache);
 entries.push({id,event,summary});
}
const verified=[...cache].filter(([,ok])=>ok).map(([url])=>url);
fs.writeFileSync(output,JSON.stringify({entries,verified}),{mode:0o600});
console.log(JSON.stringify({unresolvedFixtures:preview.remaining.length,providerEvidence:entries.length,verifiedImages:verified.length,errors}));
