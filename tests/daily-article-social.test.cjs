const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const origin='automated',nowMs=Date.parse('2026-12-13T12:00:00Z');
const run={task:'editorial-preview',subject_key:'daily-2026-12-13',status:'draft_created'};
const channel=(n,provider,channel_key,settings)=>({id:id(n),provider,channel_key,settings,is_enabled:true,supports_media:true,ready:true,mediaReady:true,surface_scope:'public_media'});
const channels=[channel(1,'buffer','buf_fb1',{profile_id:'profile1'}),channel(2,'telegram','tg_public_1',{chat_ids:['-10012345']}),channel(3,'meta','fb1',{page_id:'12345'})];
const route=(n,kind='morning_preview',include_cover=true)=>({channel_id:id(n),kind,is_enabled:true,include_cover});
const release={eligible:true,articleId:id(50),revisionId:id(51),slug:'morning-football-preview-2026-12-13',title:'Morning football preview'};
const cover={id:id(99),contentType:'image/png',byteSize:30000,eligible:true};
const args={origin,runs:[run],release,channels,routes:[route(1),route(2,'evening_roundup'),route(3,'morning_preview',false)],cover,nowMs};
test('only ledger-backed first release daily kinds are eligible, with valid WAT matchday',async()=>{
 const {dailyArticleKind}=await import('../lib/media/daily-article-social.mjs');
 assert.equal(dailyArticleKind('human',[run]),null);
 assert.equal(dailyArticleKind(origin,[run,run]),null);
 for(const patch of [{status:'generating'},{task:'match-analysis'},{task:'pro-slip'},{subject_key:id(1)},{subject_key:'daily-2026-02-30'},{subject_key:'daily-2026-12-13-retry1'}])
  assert.equal(dailyArticleKind(origin,[{...run,...patch}]),null);
 assert.equal(dailyArticleKind(origin,[{...run,task:'results-roundup',subject_key:'daily-2026-12-13-retry1'}]).kind,'evening_roundup');
 assert.equal(dailyArticleKind(origin,[run]).start,Date.parse('2026-12-12T23:00:00Z'));
});
test('preview and roundup route independently, canonical link and required cover, daily dedupe',async()=>{
 const {planDailyArticleShares:plan}=await import('../lib/media/daily-article-social.mjs');
 const jobs=plan(args);
 assert.deepEqual(jobs.map(j=>j.channelId),[id(1),id(3)]);
 assert.deepEqual(jobs.map(j=>j.mediaAssetIds),[[id(99)],[]]);
 assert.equal(jobs[0].linkUrl,'https://factsport.com/news/'+release.slug);
 assert.equal(jobs[0].revisionId,release.revisionId);
 assert.equal(plan({...args,release:{...release,revisionId:id(52)}})[0].idempotencyKey,jobs[0].idempotencyKey);
 const roundup={...run,task:'results-roundup',subject_key:'daily-2026-12-13-retry1'};
 assert.deepEqual(plan({...args,runs:[roundup]}).map(j=>j.channelId),[id(2)]);
 assert.equal(plan({...args,runs:[{...roundup,subject_key:'daily-2026-12-13'}]})[0].idempotencyKey,plan({...args,runs:[roundup]})[0].idempotencyKey);
});
test('unapproved, stale, disabled, invalid or unsafe routes fail closed; no silent image downgrade',async()=>{
 const {planDailyArticleShares:plan}=await import('../lib/media/daily-article-social.mjs');
 for(const patch of [{release:{...release,eligible:false}},{release:{...release,slug:'../private'}},{release:{...release,title:'Pro Slip'}},{origin:'human'},{routes:[]},{nowMs:Date.parse('2026-12-16T12:00:00Z')},{nowMs:Date.parse('2026-12-10T12:00:00Z')}])assert.deepEqual(plan({...args,...patch}),[]);
 assert.deepEqual(plan({...args,cover:null}).map(j=>j.channelId),[id(3)]);
 assert.deepEqual(plan({...args,channels:channels.map(c=>({...c,ready:false}))}),[]);
 assert.deepEqual(plan({...args,channels:[...channels,channel(4,'buffer','buf_fb2',{profile_id:'profile1'})]}).map(j=>j.channelId),[id(3)]);
 assert.deepEqual(plan({...args,channels:[channel(4,'telegram','tg_general',{chat_ids:['-10012345']}),channel(5,'make','make1',{route_key:'route'})],routes:[route(4),route(5)]}),[]);
 assert.deepEqual(plan({...args,channels:[...channels,channel(4,'telegram','tg_general',{chat_ids:['-10012345']})],routes:[route(2)]}),[]);
 assert.deepEqual(plan({...args,routes:[route(1),route(1),route(3)]}).map(j=>j.channelId),[id(3)]);
});
test('migration defaults off and queue integration occurs after review, with route recheck',()=>{
 const migration=fs.readFileSync('db/migrations/0070_factsport_daily_article_social_routes.sql','utf8');
 assert.match(migration,/is_enabled boolean NOT NULL DEFAULT false/);
 assert.match(migration,/auto_article_kind IS NULL OR \(article_id IS NOT NULL AND article_revision_id IS NOT NULL\)/);
 assert.match(migration,/GRANT SELECT ON public.public_social_article_route_enabled TO factsport_v2_social_dispatcher/);
 const actions=fs.readFileSync('app/admin/news/actions.ts','utf8');
 assert.match(actions,/articles\[0\].status!=='published'&&articles\[0\].origin!=='imported'/);
 assert.ok(actions.indexOf("workflow_status='published', published_at=now()")<actions.indexOf('await queuePublishedArticleShares(tx,'));
 const queue=fs.readFileSync('lib/media/queue-published-article-shares.ts','utf8');
 assert.match(queue,/ON CONFLICT \(idempotency_key\) DO NOTHING RETURNING id/);
 assert.match(queue,/INSERT INTO public.media_social_outbox\(publication_id,status,available_at\)/);
 for(const p of ['claim','deliver'])assert.match(fs.readFileSync('app/api/internal/social/'+p+'/route.ts','utf8'),/public.public_social_article_route_enabled/);
 assert.match(fs.readFileSync('app/admin/social/actions.ts','utf8'),/saveDailyArticleRoute[\s\S]*authorizeMediaEditorialAction\('social_admin'\)/);
});

test('cover-required Buffer route respects direct upload size ceiling',async()=>{
 const {planDailyArticleShares:plan}=await import('../lib/media/daily-article-social.mjs');
 assert.deepEqual(plan({...args,cover:{...cover,byteSize:2500001}}).map(j=>j.channelId),[id(3)]);
 assert.deepEqual(plan({...args,cover:{...cover,byteSize:2500000}}).map(j=>j.channelId),[id(1),id(3)]);
});

test('new manual news shares a real summary to the union of enabled routes, excluding imports and duplicate destinations',async()=>{
 const {planPublishedArticleShares:plan}=await import('../lib/media/daily-article-social.mjs');
 const input={...args,origin:'manual',runs:[],release:{...release,slug:'arsenal-news',title:'Arsenal news',excerpt:'Arsenal have strengthened their position after an important victory, moving closer to the league leaders.'},routes:[route(1),route(1,'evening_roundup'),route(2,'evening_roundup'),route(3)]};
 const result=plan(input);
 assert.deepEqual(result.map(j=>j.channelId),[id(1),id(2),id(3)]);
 assert.ok(result.every(j=>j.kind==='news_article'&&j.contentText!==input.release.title&&j.mediaAssetIds.length===0));
 assert.deepEqual(plan({...input,origin:'imported'}),[]);
 assert.deepEqual(plan({...input,release:{...input.release,excerpt:'',bodyMarkdown:''}}),[]);
 assert.equal(result[0].idempotencyKey,'auto-news-v1:'+release.articleId+':'+id(1));
 const daily=plan({...args,release:{...args.release,excerpt:input.release.excerpt},cover:null});
 assert.deepEqual(daily.map(j=>j.channelId),[id(1),id(3)]);
});
