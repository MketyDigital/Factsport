import {telegramRoutingConflict} from './telegram-destination-policy.mjs';
import detector from '../social-match-event-policy.cjs';
import lineupPolicy from '../live/starting-xi.cjs';
import { sameTeamIdentity } from '../ingestion/factsport-team-identity.mjs';
import {lineupArtworkSnapshot} from './lineup-artwork.mjs';
import {matchHashtagGroups,appendMatchHashtags} from './match-social-hashtags.mjs';
import {socialProseKey,matchChannelHeadline,socialVoice} from './social-channel-voice.mjs';
import { matchArtworkSpec } from './visual-artwork.mjs';

const { detectMatchSocialEvent } = detector;
export const EVENT_ROUTING_VERSION = 'factsport-media-event-routing-v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINEUP_CHANNELS = new Set(['buf_x1','buf_x2','fb1','make1']);
const PROVIDERS = new Set(['meta','telegram','buffer','make']);
const LABELS = {goals:'Goal update',lineups:'Starting lineups',kickoff:'Kickoff',fulltime:'Full time',halftime:'Half time',var_overturn:'Score correction',penalty_awarded:'Penalty awarded'};
const clean = (value, max=120) => typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max) : '';
const fold = value => clean(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
const enabled = rows => Array.isArray(rows) ? rows.filter(r=>r?.is_enabled===true).map(r=>clean(r.display_name||r.normalized_name)).filter(Boolean) : [];
const day = (value, timezone) => {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  try { return new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date); } catch { return null; }
};
const vip = (match, teams, leagues) => teams.some(t=>sameTeamIdentity(t,match.home_team)||sameTeamIdentity(t,match.away_team)) || leagues.some(l=>fold(l)===fold(match.league));
const reject = reason => ({version:EVENT_ROUTING_VERSION,reason,event:null,deliveries:[]});
const hashtag = value => clean(value,42).replace(/[^\p{L}\p{N}]/gu,'');
const lineupNames = value => lineupPolicy.startingXI(value).map(p=>clean(p,60));
const safeCopy = value => !/(?:https?:\/\/[^\s]*\b(?:bet365|betway|1xbet)|\b(?:bet now|place (?:a |your )?bet|bonus code|free bet|bookmaker|wager|pro slip)\b)/i.test(value);

// Pure plan only: no database, storage, network, provider calls or credentials.
// The caller must supply committed canonical snapshots and a complete daily
// fixture projection, plus the saved public Media routing policy.
export function planMatchSocialDeliveries(input={}) {
  const {oldMatch,newMatch,settings,channels,routes,templates,vipTeams,vipLeagues,dayMatches,nowMs} = input;
  if(settings?.is_enabled!==true)return reject('automation_disabled');
  if(!oldMatch||!newMatch||!UUID.test(newMatch.id||'')||oldMatch.id!==newMatch.id||!Number.isFinite(nowMs))return reject('invalid_snapshot');
  if(!clean(newMatch.home_team)||!clean(newMatch.away_team)||!clean(newMatch.league))return reject('missing_match_identity');
  const kickoff=Date.parse(newMatch.match_date||'');
  if(!Number.isFinite(kickoff)||nowMs<kickoff-4*3600000||nowMs>kickoff+5*3600000)return reject('outside_live_window');
  const timezone=settings.timezone||'UTC';
  const today=day(nowMs,timezone);
  if(!today)return reject('invalid_timezone');
  const teams=enabled(vipTeams),leagues=enabled(vipLeagues);
  let audience='vip';
  if(!vip(newMatch,teams,leagues)){
    if(settings.fallback_first_match_when_no_vip_today!==true||input.dayMatchesComplete!==true||!Array.isArray(dayMatches))return reject('fallback_unavailable');
    const fixtures=dayMatches.filter(m=>m&&UUID.test(m.id||'')&&day(m.match_date,timezone)===today).sort((a,b)=>Date.parse(a.match_date)-Date.parse(b.match_date)||a.id.localeCompare(b.id));
    if(fixtures.some(m=>vip(m,teams,leagues)))return reject('vip_fixture_exists');
    if(fixtures[0]?.id!==newMatch.id)return reject('not_first_fixture');
    audience='first_fixture_fallback';
  }
  // Canonical writers can verify a provisional final in a later commit.
  // Emit the first verified final once; never replay a verified terminal correction.
  const finalStatus=m=>['FT','FINISHED','AET','PEN'].includes(String(m.status||'').toUpperCase());
  const verified=m=>finalStatus(m)&&['espn','football-data'].includes(m.final_result_provider)&&Number.isFinite(Date.parse(m.final_result_verified_at||''))&&Number.isSafeInteger(m.home_score)&&Number.isSafeInteger(m.away_score)&&m.home_score>=0&&m.away_score>=0;
  const prior=finalStatus(oldMatch)&&!verified(oldMatch)&&verified(newMatch)?{...oldMatch,status:'LIVE'}:oldMatch;
  const event=detectMatchSocialEvent({oldMatch:prior,newMatch,nowMs,onlyLineups:input.onlyLineups===true});
  if(!event)return reject('no_event');
  if(event.baseEventKey==='fulltime'&&!verified(newMatch))return reject('unverified_final');
  let url;
  try {
    const base=new URL(settings.frontend_base_url);
    if(base.protocol!=='https:'||!['factsport.com','www.factsport.com'].includes(base.hostname)||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash)return reject('invalid_public_base');
    url=new URL('/match/'+event.matchId,base).href;
  }catch{return reject('invalid_public_base');}
  const match=event.match, type=event.baseEventKey;
  const score=match.home_score===null||match.away_score===null?'':match.home_score+' – '+match.away_score;
  const secondHalf=type==='kickoff'&&event.details.period==='second_half';
  const pre=type==='lineups'||(type==='kickoff'&&!secondHalf);
  const home=clean(match.home_team),away=clean(match.away_team);
  const stakes=[clean(match.league),clean(match.stage),clean(match.match_group)].filter(Boolean).join(' · ');
  const cta='Follow the match centre: '+url;
  const values={HOME:home,AWAY:away,H_SCORE:pre?'':String(match.home_score??''),A_SCORE:pre?'':String(match.away_score??''),LINK:url,TIME:clean(event.details.time,20),SCORER:clean(event.details.scorer,150),STATUS:secondHalf?'Second-half kickoff':LABELS[type],HASHTAGS:[hashtag(home),hashtag(away),hashtag(match.league)].filter(Boolean).map(v=>'#'+v).join(' '),STAKES:stakes,ROUND:clean(match.stage),GROUP:clean(match.match_group),CTA:cta,PRE_CTA:cta};
  const headline=values.STATUS+': '+home+(pre||!score?' vs ':' '+score+' ')+away;
  const goalArtwork=type==='goals'&&event.details.goalSide?{side:event.details.goalSide,player:clean(event.details.goalPlayer,70),time:values.TIME,ownGoal:event.details.ownGoal===true}:null;
  const artworkMatch=goalArtwork?{...match,goalArtwork}:match;
  // The headline already names both clubs. Identify the credited side without repeating its long name.
  const compactScorer=goalArtwork?['Goal ('+goalArtwork.side+')',goalArtwork.player+(goalArtwork.ownGoal?' (own goal)':''),values.TIME].filter(Boolean).join(' — '):values.SCORER;
  const lineups=type==='lineups'?['Starting XI — '+home+': '+lineupNames(match.lineups?.home).join(', '),'Starting XI — '+away+': '+lineupNames(match.lineups?.away).join(', ')].join('\n'):'';
  const deliveries=[];
  const seen=new Set(),usedProse=new Set();
  for(const channel of Array.isArray(channels)?channels:[]){
    if(!UUID.test(channel?.id||'')||seen.has(channel.id)||channel.is_enabled!==true||channel.surface_scope!=='public_media'||!PROVIDERS.has(channel.provider))continue;
    if(type==='lineups'&&!LINEUP_CHANNELS.has(channel.channel_key))continue;
    if(channel.provider==='telegram'&&telegramRoutingConflict(channel.channel_key,channel.settings,true,channels))continue;
    if(!Array.isArray(routes)||!routes.some(r=>r?.channel_id===channel.id&&r.event_key===type&&r.is_enabled===true))continue;
    const template=Array.isArray(templates)?templates.find(t=>t?.channel_id===channel.id&&t.event_key===type):null;
    if(typeof template?.template_text==='string'&&[...template.template_text.matchAll(/\[([A-Z_]+)\]/g)].some(m=>!Object.hasOwn(values,m[1])))continue;
    const isX=channel.provider==='buffer'&&/^buf_x[12]$/.test(channel.channel_key);
    const xRequiresArt=isX&&['lineups','kickoff'].includes(type);
    const art=settings.images_enabled===true&&channel.supports_media===true&&(!isX||xRequiresArt)?matchArtworkSpec(type,artworkMatch):null;
    // X artwork is preferred; text remains eligible when artwork is disabled.
    const limit=channel.provider==='telegram'?(art?1024:4096):channel.provider==='buffer'&&/^buf_x[12]$/.test(channel.channel_key)?250:10000;
    const custom=typeof template?.template_text==='string'&&template.template_text.trim();
    const channelHeadline=matchChannelHeadline(channel.channel_key,{type,home,away,score,pre,secondHalf,headline});
    const defaultCopy=[channelHeadline,values.SCORER,stakes,lineups,cta].filter(Boolean).join('\n\n');
    const explicitLink=custom&&template.template_text.includes('[LINK]');
    let copy=custom?template.template_text.replace(/\[([A-Z_]+)\]/g,(_,key)=>key==='HASHTAGS'&&isX?matchHashtagGroups(match).primary.join(' '):explicitLink&&['CTA','PRE_CTA'].includes(key)?'Follow the match centre:':values[key]??'') : defaultCopy;
    // Custom templates may omit SCORER; always identify the credited team.
    if(goalArtwork&&!copy.includes(values.SCORER))copy+='\n\n'+values.SCORER;
    // A legacy penalty template can contain only the minute and CTA.
    if(type==='penalty_awarded'&&(!copy.includes(home)||!copy.includes(away)))copy=channelHeadline+'\n\n'+copy;
    if(!copy.includes(url))copy+='\n\n'+cta;
    // Preserve the event headline and canonical link. Full lineups remain in
    // the match centre and (when available) on the formation artwork.
    // Never silently rewrite an operator's custom template.
    if(!custom&&copy.length>limit){
      const compact=[channelHeadline,values.SCORER,stakes,type==='lineups'?'View both starting XIs:':'',url].filter(Boolean);
      copy=compact.join('\n');
      if(copy.length>limit)copy=[channelHeadline,values.SCORER,url].filter(Boolean).join('\n');
      if(copy.length>limit)copy=[channelHeadline,url].join('\n');
    }
    if(isX){
      if(type==='lineups'){
        // Preserve a safe, compact saved X template rather than overwriting both accounts.
        // The poster carries the player list; the caption must identify both teams.
        if(custom&&(!safeCopy(copy)||/<\/?[a-z][^>]*>/i.test(copy)))continue;
        if(!custom||!copy.includes(home)||!copy.includes(away)||!appendMatchHashtags(copy,match,limit))copy=[channelHeadline,'View both starting XIs:',url].join('\n');
        if(!appendMatchHashtags(copy,match,limit))copy=[channelHeadline,url].join('\n');
      }
      if(!custom&&type!=='lineups'){
        // Prefer the existing copy; reserve room for all four primary tags.
        const withTags=appendMatchHashtags(copy,match,limit);
        if(!withTags)copy=[channelHeadline,values.SCORER,url].filter(Boolean).join('\n');
      }
      let tagged=appendMatchHashtags(copy,match,limit);
      // A short, valid template may expand past the X limit with long team
      // and scorer names. Keep the facts, link and required tags using the
      // destination's compact voice; do not accept oversized/unsafe templates.
      if(!tagged&&custom&&template.template_text.length<=200&&safeCopy(copy)&&!/<\/?[a-z][^>]*>/i.test(copy)&&template.template_text.includes('[HOME]')&&template.template_text.includes('[AWAY]')){
        tagged=appendMatchHashtags([channelHeadline,values.SCORER,url].filter(Boolean).join('\n'),match,limit);
        if(!tagged)tagged=appendMatchHashtags([channelHeadline,compactScorer,url].filter(Boolean).join('\n'),match,limit);
      }
      if(!tagged&&!custom&&goalArtwork)tagged=appendMatchHashtags([channelHeadline,compactScorer,url].filter(Boolean).join('\n'),match,limit);
      if(!tagged)continue;
      copy=tagged;
    }
    if(!copy.trim()||copy.length>limit||/<\/?[a-z][^>]*>/i.test(copy)||!safeCopy(copy))continue;
    // If two saved templates render identical prose, retain the first and
    // render the later destination's own factual voice, not a cosmetic tag change.
    if(usedProse.has(socialProseKey(copy))){
      const alternatives=isX?[
        [channelHeadline,values.SCORER,url].filter(Boolean).join('\n'),
        [socialVoice(channel.channel_key,'match')+' — '+headline,values.SCORER,url].filter(Boolean).join('\n')
      ]:[defaultCopy,[socialVoice(channel.channel_key,'match')+' — '+headline,values.SCORER,lineups,cta].filter(Boolean).join('\n\n')];
      const distinct=alternatives.map(v=>isX?appendMatchHashtags(v,match,limit):v).find(v=>v&&v.length<=limit&&safeCopy(v)&&!usedProse.has(socialProseKey(v)));
      if(!distinct)continue;
      copy=distinct;
    }
    usedProse.add(socialProseKey(copy));
    deliveries.push({channelId:channel.id,idempotencyKey:event.dedupeKey+':'+channel.id,contentSnapshot:{routingVersion:EVENT_ROUTING_VERSION,contentText:copy,linkUrl:url,artworkSpec:art,channelKey:channel.channel_key,provider:channel.provider,templateVersion:template?.updated_at||null,scope:'public_media'}});
    seen.add(channel.id);
  }
  if(!deliveries.length)return reject('no_eligible_route');
  return {version:EVENT_ROUTING_VERSION,reason:'planned',event:{matchId:event.matchId,eventKey:event.eventKey,eventType:type,dedupeKey:event.dedupeKey,matchVersion:Number.isSafeInteger(newMatch.version)?newMatch.version:null,eventPayload:{match:{id:match.id,home_team:home,away_team:away,home_score:match.home_score,away_score:match.away_score,status:match.status,match_date:match.match_date,league:clean(match.league),stage:clean(match.stage),match_group:clean(match.match_group),...(type==='lineups'?{lineupArtwork:lineupArtworkSnapshot(match.lineups)}:{}),...(goalArtwork?{goalArtwork}:{})},details:{scorer:values.SCORER,time:values.TIME},detectedAt:event.detectedAt},policySnapshot:{version:EVENT_ROUTING_VERSION,audience,timezone,imagesEnabled:settings.images_enabled===true,settingsVersion:settings.updated_at||null,channelIds:deliveries.map(d=>d.channelId)}},deliveries};
}
