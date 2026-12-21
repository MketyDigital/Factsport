import {socialVoice,socialProseKey} from './social-channel-voice.mjs';
// Deterministic public editorial digest routing; never calls AI or a provider.
import { independentTelegramKey, telegramRoutingConflict } from './telegram-destination-policy.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayPattern=/^daily-(\d{4}-\d{2}-\d{2})(?:-retry1)?$/;
export function dailyArticleKind(origin, runs) {
  if(origin!=='automated'||!Array.isArray(runs)||runs.length!==1)return null;
  const run=runs[0];
  if(run?.status!=='draft_created')return null;
  const match=dayPattern.exec(run.subject_key||'');
  if(!match)return null;
  const day=match[1],start=Date.parse(day+'T00:00:00+01:00');
  if(!Number.isFinite(start)||new Date(start+3600000).toISOString().slice(0,10)!==day)return null;
  if(run.task==='editorial-preview'&&run.subject_key.endsWith('-retry1'))return null;
  const kind=run.task==='editorial-preview'?'morning_preview':run.task==='results-roundup'?'evening_roundup':null;
  return kind?{kind,day,start}:null;
}
function destination(c){
  if(c.provider==='buffer'&&/^buf_(?:x[12]|fb[12])$/.test(c.channel_key)&&/^[A-Za-z0-9_-]{1,200}$/.test(c.settings?.profile_id||''))return 'buffer:'+c.settings.profile_id;
  if(c.provider==='meta'&&/^fb[12]$/.test(c.channel_key)&&/^\d{5,30}$/.test(c.settings?.page_id||''))return 'meta:'+c.settings.page_id;
  if(c.provider==='telegram'&&independentTelegramKey(c.channel_key)&&Array.isArray(c.settings?.chat_ids)&&c.settings.chat_ids.length===1&&/^-[1-9]\d{1,19}$/.test(c.settings.chat_ids[0]))return 'telegram:'+c.settings.chat_ids[0];
  return null; // Make fallback and mixed legacy Telegram group require separate acceptance.
}
export function planDailyArticleShares({origin,runs,release,channels,routes,cover,nowMs}){
  const digest=dailyArticleKind(origin,runs);
  if(!digest||!Number.isFinite(nowMs)||nowMs<digest.start||nowMs>=digest.start+48*3600000)return [];
  if(release?.eligible!==true||!UUID.test(release.articleId||'')||!UUID.test(release.revisionId||'')||typeof release.slug!=='string'||release.slug.length>180||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(release.slug))return [];
  if(typeof release.title!=='string'||!release.title.trim()||release.title.length>240||/[<>\u0000-\u001f\u007f]|https?:\/\//i.test(release.title)||/\bpro slip\b/i.test(release.title))return [];
  if(!Array.isArray(channels)||!Array.isArray(routes)||new Set(channels.map(c=>c.id)).size!==channels.length)return [];
  const linkUrl='https://factsport.com/news/'+release.slug;
  const active=channels.filter(c=>c.is_enabled===true&&c.surface_scope==='public_media');
  const plan=[];
  for(const c of active){
    if(!UUID.test(c.id||'')||c.ready!==true)continue;
    const selected=routes.filter(r=>r.channel_id===c.id&&r.kind===digest.kind);
    if(selected.length!==1||selected[0].is_enabled!==true||typeof selected[0].include_cover!=='boolean')continue;
    const dest=destination(c);
    if(!dest||active.filter(x=>destination(x)===dest).length!==1)continue;
    if(c.provider==='telegram'&&telegramRoutingConflict(c.channel_key,c.settings,true,active))continue;
    const wantsCover=selected[0].include_cover;
    if(wantsCover&&(!cover||!UUID.test(cover.id||'')||cover.eligible!==true||c.supports_media!==true||c.mediaReady!==true||!['image/jpeg','image/png'].includes(cover.contentType)||!Number.isSafeInteger(cover.byteSize)||cover.byteSize<1||cover.byteSize>(c.provider==='buffer'?2500000:5*1024*1024)))continue;
    const limit=c.provider==='telegram'?(wantsCover?1024:4096):c.provider==='buffer'&&/^buf_x/.test(c.channel_key)?250:10000;
    const contentText=release.title.trim();
    if(contentText.length+1+linkUrl.length>limit)continue;
    plan.push({channelId:c.id,kind:digest.kind,day:digest.day,articleId:release.articleId,revisionId:release.revisionId,contentText,linkUrl,mediaAssetIds:wantsCover?[cover.id]:[],idempotencyKey:'auto-editorial-v1:'+digest.kind+':'+digest.day+':'+c.id});
  }
  return plan.sort((a,b)=>a.channelId.localeCompare(b.channelId));
}


// First public website release only. A manual article inherits the union of
// the explicitly enabled daily routes. Old daily articles are never replayed.
export function articleSocialSummary(release,limit,preferLead=false){
 const plain=value=>String(value??'')
  .replace(/<iframe\b[\s\S]*?<\/iframe>/gi,' ').replace(/<[^>]*>/g,' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g,' ').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
  .replace(/https?:\/\/\S+/gi,' ').replace(/\\([\\*_[\]{}()#+.!|<>~&-])/g,'$1')
  .replace(/[*_~`]+/g,'').replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();
 const title=plain(release.title);
 const excerpt=plain(release.excerpt);
 const lead=plain(String(release.bodyMarkdown??'').split(/\n\s*\n/).find(p=>p.trim()&&!/^#{1,6}\s|^\s*[-*]\s|^\s*<iframe/i.test(p))||'');
 const valid=v=>v.length>=35&&v.toLowerCase()!==title.toLowerCase();
 const text=preferLead&&valid(lead)?lead:valid(excerpt)?excerpt:lead;
 if(text.length<25||text.toLowerCase()===title.toLowerCase()||limit<25)return null;
 if(text.length<=limit)return text;
 const slice=text.slice(0,limit-1);
 const cut=slice.lastIndexOf(' ');
 return (cut>20?slice.slice(0,cut):slice).replace(/[,;:\s]+$/,'')+'…';
}
export function planPublishedArticleShares(args){
 const {origin,runs,release,channels,routes,cover,nowMs}=args;
 if(origin==='imported'||!['manual','ai_assisted','automated'].includes(origin)||release?.eligible!==true||!UUID.test(release.articleId||'')||!UUID.test(release.revisionId||'')||typeof release.slug!=='string'||release.slug.length>180||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(release.slug))return [];
 if(!Number.isFinite(nowMs)||!Array.isArray(channels)||!Array.isArray(routes)||new Set(channels.map(c=>c.id)).size!==channels.length)return [];
 const digest=dailyArticleKind(origin,runs);
 // A daily ledger with invalid or stale provenance may not be reclassified as news.
 if(origin==='automated'&&Array.isArray(runs)&&runs.some(r=>String(r.subject_key||'').startsWith('daily-'))&&!digest)return [];
 if(digest&&(nowMs<digest.start||nowMs>=digest.start+48*3600000))return [];
 const kind=digest?.kind||'news_article';
 const linkUrl='https://factsport.com/news/'+release.slug;
 const active=channels.filter(c=>c.is_enabled===true&&c.surface_scope==='public_media');
 const plan=[];
 for(const c of active){
  if(!UUID.test(c.id||''))continue;
  const selected=routes.filter(r=>r.channel_id===c.id&&(kind==='news_article'?['morning_preview','evening_roundup'].includes(r.kind):r.kind===kind)&&r.is_enabled===true);
  if(!selected.length||new Set(selected.map(r=>r.kind)).size!==selected.length)continue;
  const dest=destination(c);
  if(!dest||active.filter(x=>destination(x)===dest).length!==1)continue;
  if(c.provider==='telegram'&&telegramRoutingConflict(c.channel_key,c.settings,true,active))continue;
  // News is a short summary/link. Respect a configured daily cover if eligible;
  // missing optional artwork must not suppress an otherwise valid article share.
  const wantsCover=kind!=='news_article'&&selected.some(r=>r.include_cover===true);
  const attach=wantsCover&&cover&&UUID.test(cover.id||'')&&cover.eligible===true&&c.supports_media===true&&c.mediaReady===true&&['image/jpeg','image/png'].includes(cover.contentType)&&Number.isSafeInteger(cover.byteSize)&&cover.byteSize>0&&cover.byteSize<=(c.provider==='buffer'?2500000:5*1024*1024);
  const limit=c.provider==='buffer'&&/^buf_x/.test(c.channel_key)?250:420;
  const voice=socialVoice(c.channel_key,'news');
  const prefix=voice?voice+': ':'';
  const preferLead=['buf_x2','fb2','buf_fb2','tg_public_2'].includes(c.channel_key);
  const summary=articleSocialSummary(release,limit-linkUrl.length-1-prefix.length,preferLead);
  const contentText=summary?prefix+summary:null;
  if(!contentText||/\b(?:pro slip|bet now|bonus code|free bet)\b/i.test(contentText)||plan.some(p=>socialProseKey(p.contentText)===socialProseKey(contentText)))continue;
  plan.push({channelId:c.id,kind,day:digest?.day||null,articleId:release.articleId,revisionId:release.revisionId,contentText,linkUrl,mediaAssetIds:attach?[cover.id]:[],idempotencyKey:digest?'auto-editorial-v1:'+kind+':'+digest.day+':'+c.id:'auto-news-v1:'+release.articleId+':'+c.id});
 }
 return plan.sort((a,b)=>a.channelId.localeCompare(b.channelId));
}
