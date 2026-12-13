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
