// Render original legacy templates against the exact candidate in memory.
// No raw legacy content, credentials, provider calls or database writes.
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {planMatchSocialDeliveries} from './lib/media/match-social-routing.mjs';
import {socialProseKey} from './lib/media/social-channel-voice.mjs';
import {matchHashtagGroups} from './lib/media/match-social-hashtags.mjs';
const require=createRequire(import.meta.url);
const {readLegacyRows}=require('./scripts/inspect-legacy-social-inventory.cjs');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const keys=['buf_x1','buf_x2','fb1'];
const channels=keys.map((channel_key,i)=>({id:id(i+1),channel_key,provider:i===2?'meta':'buffer',is_enabled:true,supports_media:true,surface_scope:'public_media'}));
const active={buf_x1:['goals','lineups','kickoff','fulltime','halftime','var_overturn'],buf_x2:['goals','kickoff','fulltime'],fb1:['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded']};
const events=[...new Set(Object.values(active).flat())];
const allowed=new Set(['HOME','AWAY','H_SCORE','A_SCORE','LINK','TIME','SCORER','STATUS','HASHTAGS','STAKES','ROUND','GROUP','CTA','PRE_CTA']);
const valid=v=>typeof v==='string'&&!!v.trim()&&v.length<=10000&&!/https?:\/\/|<[^>]*>|\b(?:bet now|bonus code|free bet|pro slip)\b/i.test(v)&&[...v.matchAll(/\[([A-Z_]+)\]/g)].every(m=>allowed.has(m[1]));
const nowMs=Date.parse('2026-12-21T15:12:00Z');
const settings={is_enabled:true,images_enabled:true,timezone:'UTC',frontend_base_url:'https://factsport.com'};
const xi=side=>Array.from({length:11},(_,i)=>({name:side+' Player '+i,is_starter:true}));
const lineups={home:xi('Home'),away:xi('Away')};
try{
 const [row]=await readLegacyRows(process.env);
 const legacy=row.social_config.templates||{};
 const report={readOnly:true,rawTextExported:false,providerSends:0,selected:[],cases:[]};
 for(const event of events){
  const templates=[];
  const routes=channels.filter(c=>active[c.channel_key].includes(event)).map(c=>({channel_id:c.id,event_key:event,is_enabled:true}));
  for(const c of channels.filter(c=>active[c.channel_key].includes(event))){
   const group=legacy[event]||{};
   const alias=c.channel_key==='buf_x1'?'make1':c.channel_key==='buf_x2'?'make2':null;
   const key=valid(group[c.channel_key])?c.channel_key:alias&&valid(group[alias])?alias:null;
   report.selected.push({event,channel:c.channel_key,source:key,available:!!key});
   if(key)templates.push({channel_id:c.id,event_key:event,template_text:group[key]});
  }
  for(const [home,away,league] of [['Man City','Liverpool','Premier League'],['Borussia Monchengladbach','Bayer Leverkusen','Bundesliga'],['Manchester United','Tottenham Hotspur','Premier League']]){
   const base={id:id(100),home_team:home,away_team:away,league,match_date:'2026-12-21T15:00:00Z',status:'LIVE',home_score:0,away_score:0,match_events:[]};
   const goal={...base,home_score:1,match_events:[{id:'goal1',type:'goal',team:'home',player:'Synthetic Player With Long Name',time:'12'}]};
   const pairs={goals:[base,goal],kickoff:[{...base,status:'SCHEDULED'},base],lineups:[base,{...base,lineups}],fulltime:[base,{...base,status:'FT',final_result_provider:'espn',final_result_verified_at:new Date(nowMs).toISOString()}],halftime:[base,{...base,status:'HT'}],var_overturn:[{...base,home_score:1},base],penalty_awarded:[base,{...base,match_events:[{id:'pen1',type:'penalty_awarded',time:'12'}]}]};
   const [oldMatch,newMatch]=pairs[event];
   const args={oldMatch,newMatch,settings,channels,routes,vipTeams:[{display_name:home,is_enabled:true}],vipLeagues:[],nowMs};
   const baseline=planMatchSocialDeliveries(args),p=planMatchSocialDeliveries({...args,templates});
   const posts=p.deliveries.map(d=>d.contentSnapshot);
   const checks=posts.map(d=>({channel:d.channelKey,length:d.contentText.length,canonicalLink:d.contentText.split(d.linkUrl).length===2,teams:d.contentText.includes(home)&&d.contentText.includes(away),hasCoreTags:!d.channelKey.startsWith('buf_x')||matchHashtagGroups(newMatch).primary.every(t=>d.contentText.includes(t)),requiredArtwork:!d.channelKey.startsWith('buf_x')||!['lineups','kickoff'].includes(event)||!!d.artworkSpec}));
   report.cases.push({event,fixture:home+' / '+away,expected:baseline.deliveries.length,rendered:posts.length,distinct:new Set(posts.map(d=>socialProseKey(d.contentText))).size===posts.length,checks,missing:routes.filter(r=>!p.deliveries.some(d=>d.channelId===r.channel_id)).map(r=>channels.find(c=>c.id===r.channel_id).channel_key)});
  }
 }
 report.ready=report.selected.every(s=>s.available)&&report.cases.every(c=>c.expected===c.rendered&&c.distinct&&c.checks.every(x=>x.canonicalLink&&x.teams&&x.hasCoreTags&&x.requiredArtwork));
 fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}catch{console.error('Legacy template rendering evidence unavailable; raw data withheld.');process.exitCode=1;}
