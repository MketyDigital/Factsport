import {socialProseKey,channelDailyHeading} from './social-channel-voice.mjs';
import {telegramRoutingConflict,independentTelegramKey} from './telegram-destination-policy.mjs';
const TYPES=['daily_fixtures','daily_results'];
const PROVIDERS=new Set(['meta','buffer','telegram','make']);
const SCHEDULED=new Set(['SCHEDULED','TIMED','NS','PRE_MATCH','PRE','UPCOMING','TBD','DELAYED']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const reject=reason=>({reason,event:null,deliveries:[]});
const safeCopy=value=>!/(?:<\/?[a-z][^>]*>|\b(?:bet now|place (?:a |your )?bet|bonus code|free bet|bookmaker|wager|pro slip)\b)/i.test(value);
const DAY=86400000,WAT=3600000;
const FINAL=new Set(['FT','FINISHED','AET','PEN','AWARDED']);
const LIVE=new Set(['LIVE','IN_PLAY','IN','1H','2H','HT','HALFTIME','HALF TIME','HALF-TIME','ET','EXTRA TIME','P','PENALTIES']);
const VALID=new Set([...SCHEDULED,...LIVE,...FINAL,'PAUSED','SUSPENDED']);
const CLOSED=new Set([...FINAL,'CANCELLED','CANCELED','CANC','POSTPONED','PST','ABD','ABANDONED']);
export const allRecordedMatchesFinished=matches=>Array.isArray(matches)&&matches.length<=300&&matches.some(m=>FINAL.has(m.status))&&matches.every(m=>CLOSED.has(m.status));
// Retire previous-day schedules. Preserve existing UTC storage; accept only
// 22:55–22:59 UTC (23:55–23:59 WAT), with 22:55 as the compatibility default.
export const resultsMinuteUtc=n=>Number.isInteger(n)&&n>=1375&&n<=1379?n:1375;
export const watDay=nowMs=>new Date(nowMs+WAT).toISOString().slice(0,10);
export function dailyWindow(day){
 const from=Date.parse(day+'T00:00:00Z')-WAT;
 return {from:new Date(from).toISOString(),to:new Date(from+DAY).toISOString()};
}
const localMinute=n=>(n+60)%1440;
const recordedScore=m=>Number.isSafeInteger(m.home_score)&&Number.isSafeInteger(m.away_score)&&m.home_score>=0&&m.away_score>=0&&m.home_score<=99&&m.away_score<=99?m.home_score+'–'+m.away_score:null;
export function dueDailySocial(settings,nowMs){
 if(!Number.isFinite(nowMs))throw Error('invalid_daily_clock');
 const date=new Date(nowMs+WAT),minute=date.getUTCHours()*60+date.getUTCMinutes(),out=[];
 const day=watDay(nowMs);
 for(const type of TYPES){
  const stored=settings?.[type+'_minute_utc'];
  if(settings?.[type+'_enabled']!==true||!Number.isInteger(stored)||stored<0||stored>1439)continue;
  const start=localMinute(type==='daily_results'?resultsMinuteUtc(stored):stored);
  if(type==='daily_fixtures'&&(minute<start||minute>=Math.min(start+120,1440)))continue;
  // Results can be emitted before the deadline only when all recorded matches
  // are terminal. At the deadline emit the actual statuses without waiting.
  out.push({type,day,...dailyWindow(day),elapsedMinutes:minute-start,deadlineReached:minute>=start});
 }
 return out;
}
export function dailySocialSnapshot(type,day,matches){
 if(!TYPES.includes(type)||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Array.isArray(matches)||matches.length>300||new Set(matches.map(m=>m?.id)).size!==matches.length)return null;
 const from=Date.parse(day+'T00:00:00Z')-WAT;
 if(!Number.isFinite(from)||watDay(from)!==day)return null;
 const rows=[];
 for(const m of matches){
  if(!UUID.test(m?.id||'')||!Number.isFinite(Date.parse(m.match_date)))return null;
  const time=Date.parse(m.match_date);
  if(time<from||time>=from+DAY)return null;
  if(!VALID.has(m.status))continue;
  const home=clean(m.home_team,80),away=clean(m.away_team,80),league=clean(m.league,80);
  if(!home||!away||!league||![home,away,league].every(safeCopy))return null;
  const kickoff=new Date(time+WAT).toISOString().slice(11,16);
  const final=FINAL.has(m.status),live=LIVE.has(m.status)||m.status==='PAUSED',suspended=m.status==='SUSPENDED';
  const result=final||live?recordedScore(m):null;
  const detail=final?({AET:'AET',PEN:'PEN · recorded score',AWARDED:'Awarded'}[m.status]||'FT'):live?'Live':suspended?'Suspended':'Scheduled';
  rows.push({home,away,league,kickoff,score:type==='daily_results'?result:null,detail:type==='daily_results'?detail:'WAT'});
 }
 rows.sort((a,b)=>a.league.localeCompare(b.league)||a.kickoff.localeCompare(b.kickoff)||a.home.localeCompare(b.home)||a.away.localeCompare(b.away));
 return {day,timezone:'WAT',rows};
}
export function dailySocialArtworkSpec(type,snapshot){
 if(!TYPES.includes(type)||!snapshot||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.day)||!Array.isArray(snapshot.rows)||!snapshot.rows.length||snapshot.rows.length>300)return null;
 const results=type==='daily_results';
 const rows=snapshot.rows;
 if(rows.some(r=>!r||typeof r.home!=='string'||typeof r.away!=='string'||typeof r.league!=='string'||r.home.length>80||r.away.length>80||r.league.length>80||!/^\d{2}:\d{2}$/.test(r.kickoff)||!(r.score===null||/^\d{1,2}–\d{1,2}$/.test(r.score))||!['UTC','FT','AET','PEN · recorded score','Awarded','Pending','WAT','Live','Scheduled','Suspended'].includes(r.detail)))return null;
 const label=results?'DAILY RESULTS':'TODAY’S FIXTURES';
 return {type,label,accent:results?'#ffd26b':'#60e5fa',ink:results?'#6d4325':'#154e88',scene:'scoreboard',title:label,lines:[],category:'Football · '+snapshot.day,altText:label+' '+snapshot.day+' · '+rows.length+' fixtures',daily:{day:snapshot.day,...(snapshot.timezone==='WAT'?{timezone:'WAT'}:{}),total:rows.length,rows:rows.slice(0,10).map(r=>({...r}))}};
}
function copyFor(type,snapshot,template,limit,link,channelKey){
 const results=type==='daily_results';
 const title=(results?'Daily results':'Today’s fixtures')+' · '+snapshot.day+' ('+(snapshot.timezone||'UTC')+')';
 const heading=template?title:channelDailyHeading(channelKey,title);
 const list=[];
 let previous='';
 const append=(rows)=>rows.join('\n');
 for(const r of snapshot.rows){
  const heading=r.league!==previous?r.league+':\n':'';
  const line=heading+r.home+(results&&r.score?' '+r.score+' ':' vs ')+r.away+(results?' · '+r.detail+(r.detail==='Scheduled'?' '+r.kickoff+' '+(snapshot.timezone||'UTC'):''):' · '+r.kickoff+' '+(snapshot.timezone||'UTC'));
  list.push(line);previous=r.league;
 }
 const validTemplate=typeof template==='string'&&template.trim();
 if(validTemplate&&(/https?:\/\//i.test(template)||!safeCopy(template)||Array.from(template.matchAll(/\[([A-Z_]+)\]/g)).some(m=>!['AI_TEXT','MATCH_LIST','LINK','DATE','COUNT'].includes(m[1]))||!(/\[(AI_TEXT|MATCH_LIST)\]/.test(template))))return null;
 for(let n=list.length;n>=0;n--){
  const body=[heading,append(list.slice(0,n)),n<list.length?(list.length-n)+' more on Factsport.':''].filter(Boolean).join('\n\n');
  let text=validTemplate?template.replace(/\[([A-Z_]+)\]/g,(_,k)=>({AI_TEXT:body,MATCH_LIST:body,LINK:link,DATE:snapshot.day,COUNT:String(list.length)})[k]||''):body;
  if(!text.includes(link))text+='\n\n'+link;
  if(text.length<=limit&&safeCopy(text))return text;
 }
 return null;
}
// Pure deterministic plan; the caller reads canonical rows with a 301-row
// sentinel and persists all destination snapshots in one transaction.
export function planDailySocial({due,matches,settings,channels,routes,templates,nowMs}){
 if(!due||!TYPES.includes(due.type)||settings?.[due.type+'_enabled']!==true||!Number.isFinite(nowMs))return reject('daily_disabled');
 const snapshot=dailySocialSnapshot(due.type,due.day,matches);
 if(!snapshot)return reject('invalid_daily_snapshot');
 if(!snapshot.rows.length)return reject('no_fixtures');
 if(due.type==='daily_results'&&!due.deadlineReached&&!allRecordedMatchesFinished(matches))return reject('awaiting_last_match');
 const link='https://factsport.com/matches',art=dailySocialArtworkSpec(due.type,snapshot);
 if(!art)return reject('invalid_daily_artwork');
 const key=due.type+':'+due.day,deliveries=[],seen=new Set(),usedProse=new Set();
 for(const c of [...(channels||[])].sort((a,b)=>String(a?.channel_key||'').localeCompare(String(b?.channel_key||'')))){
  if(!UUID.test(c?.id||'')||seen.has(c.id)||c.is_enabled!==true||c.surface_scope!=='public_media'||!PROVIDERS.has(c.provider))continue;
  if(!(routes||[]).some(r=>r.channel_id===c.id&&r.event_key===due.type&&r.is_enabled===true))continue;
  // Independent slots preserve the two public chats' differing preferences;
  // never fan out a daily post to an unverified mixed legacy Telegram group.
  if(c.provider==='telegram'&&(!independentTelegramKey(c.channel_key)||telegramRoutingConflict(c.channel_key,c.settings,true,channels)))continue;
  const artwork=settings.images_enabled===true&&c.supports_media===true&&c.provider!=='make'?art:null;
  const limit=c.provider==='telegram'?(artwork?1024:4096):c.provider==='buffer'&&/^buf_x/.test(c.channel_key)?250:10000;
  const template=(templates||[]).find(t=>t.channel_id===c.id&&t.event_key===due.type);
  let text=copyFor(due.type,snapshot,template?.template_text,limit,link,c.channel_key);
  if(!text)continue;
  if(usedProse.has(socialProseKey(text)))text=copyFor(due.type,snapshot,null,limit,link,c.channel_key);
  if(!text||usedProse.has(socialProseKey(text)))continue;
  usedProse.add(socialProseKey(text));
  deliveries.push({channelId:c.id,idempotencyKey:key+':'+c.id,contentSnapshot:{routingVersion:'factsport-daily-social-v1',scope:'public_media',provider:c.provider,channelKey:c.channel_key,contentText:text,linkUrl:link,artworkSpec:artwork,templateVersion:template?.updated_at||null}});
  seen.add(c.id);
 }
 if(!deliveries.length)return reject('no_eligible_route');
 return {reason:'planned',event:{matchId:null,matchVersion:null,eventType:due.type,eventKey:due.day,dedupeKey:key,eventPayload:{daily:snapshot,detectedAt:new Date(nowMs).toISOString()},policySnapshot:{version:'factsport-daily-social-v1',timezone:'Africa/Lagos',channelIds:deliveries.map(d=>d.channelId)}},deliveries};
}
