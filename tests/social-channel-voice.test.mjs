import test from 'node:test';
import assert from 'node:assert/strict';
import {planMatchSocialDeliveries} from '../lib/media/match-social-routing.mjs';
import {planDailySocial} from '../lib/media/daily-social.mjs';
import {planPublishedArticleShares} from '../lib/media/daily-article-social.mjs';
import {appendMatchHashtags,matchHashtagGroups} from '../lib/media/match-social-hashtags.mjs';
import {socialProseKey} from '../lib/media/social-channel-voice.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const keys=['buf_x1','buf_x2','fb1','fb2','buf_fb1','buf_fb2','tg_public_1','tg_public_2','make1','make2'];
const channels=keys.map((channel_key,i)=>({id:id(i+1),channel_key,provider:channel_key.startsWith('buf_')?'buffer':channel_key.startsWith('fb')?'meta':channel_key.startsWith('tg_')?'telegram':'make',is_enabled:true,surface_scope:'public_media',supports_media:true,ready:true,mediaReady:true,settings:{profile_id:'profile'+i,page_id:String(10000+i),chat_ids:['-1001234'+i]}}));
const nowMs=Date.parse('2026-12-21T15:12:00Z');
const oldMatch={id:id(100),home_team:'Man City',away_team:'Liverpool',league:'Premier League',match_date:'2026-12-21T15:00:00Z',status:'LIVE',home_score:0,away_score:0,match_events:[]};
const xi=side=>Array.from({length:11},(_,i)=>({name:side+' Player '+i,is_starter:true}));
const lineups={home:xi('Home'),away:xi('Away')};
const settings={is_enabled:true,images_enabled:true,timezone:'UTC',frontend_base_url:'https://factsport.com',daily_fixtures_enabled:true,daily_results_enabled:true};
const distinct=posts=>assert.equal(new Set(posts.map(p=>socialProseKey(p))).size,posts.length);
const plan=(event_key,old,newMatch,templates=[])=>planMatchSocialDeliveries({oldMatch:old,newMatch,settings,channels,routes:channels.map(c=>({channel_id:c.id,event_key,is_enabled:true})),templates,vipTeams:[{display_name:'Manchester City',is_enabled:true}],vipLeagues:[],nowMs});
test('all live events preserve separate prose, canonical links, score, scorer and X required artwork',()=>{
 const cases=[
 ['goals',oldMatch,{...oldMatch,home_score:1,match_events:[{id:'goal1',type:'goal',team:'home',player:'Player A',time:'12'}]}],
 ['kickoff',{...oldMatch,status:'SCHEDULED'},oldMatch],
 ['kickoff',{...oldMatch,status:'HT'},oldMatch],
 ['lineups',oldMatch,{...oldMatch,lineups}],
 ['halftime',oldMatch,{...oldMatch,status:'HT'}],
 ['fulltime',oldMatch,{...oldMatch,status:'FT',final_result_provider:'espn',final_result_verified_at:new Date(nowMs).toISOString()}],
 ['var_overturn',{...oldMatch,home_score:1},oldMatch],
 ['penalty_awarded',oldMatch,{...oldMatch,match_events:[{id:'pen1',type:'penalty_awarded',time:'12'}]}],
 ];
 for(const [event,old,updated] of cases){
  const p=plan(event,old,updated);
  assert.equal(p.reason,'planned',event);
  assert.equal(p.deliveries.length,event==='lineups'?4:10,event);
  const posts=p.deliveries.map(d=>d.contentSnapshot);
  distinct(posts.map(d=>d.contentText));
  for(const post of posts){
   assert.ok(post.contentText.includes(post.linkUrl));
   assert.match(post.contentText,/Man City/);assert.match(post.contentText,/Liverpool/);
   if(post.channelKey.startsWith('buf_x')){
    assert.ok(post.contentText.length<=250);
    for(const tag of ['#ManCity','#LFC','#PL','#MCILIV'])assert.ok(post.contentText.includes(tag),tag);
    assert.equal(!!post.artworkSpec,['lineups','kickoff'].includes(event));
    if(event==='goals')assert.match(post.contentText,/Player A/);
   }
  }
 }
});
test('distinct saved X lineup templates survive, identical custom captions use a different factual voice',()=>{
 const templates=[{channel_id:id(1),event_key:'lineups',template_text:'Team sheets: [HOME] vs [AWAY] [LINK]'},{channel_id:id(2),event_key:'lineups',template_text:'Both XIs confirmed: [HOME] vs [AWAY] [LINK]'}];
 const p=plan('lineups',oldMatch,{...oldMatch,lineups},templates);
 assert.match(p.deliveries[0].contentSnapshot.contentText,/Team sheets/);
 assert.match(p.deliveries[1].contentSnapshot.contentText,/Both XIs confirmed/);
 const same=plan('lineups',oldMatch,{...oldMatch,lineups},templates.map(t=>({...t,template_text:templates[0].template_text})));
 assert.equal(same.deliveries.length,4);
 distinct(same.deliveries.map(d=>d.contentSnapshot.contentText));
 assert.match(same.deliveries[1].contentSnapshot.contentText,/The teams are in/);
});
test('daily fixture and results wording differs across destinations without altering facts or links',()=>{
 for(const type of ['daily_fixtures','daily_results']){
  const p=planDailySocial({due:{type,day:'2026-12-21',deadlineReached:true},matches:[{...oldMatch,status:type==='daily_results'?'FT':'SCHEDULED',home_score:2,away_score:1}],settings,channels,routes:channels.map(c=>({channel_id:c.id,event_key:type,is_enabled:true})),templates:[],nowMs});
  assert.equal(p.deliveries.length,10);
  distinct(p.deliveries.map(d=>d.contentSnapshot.contentText));
  assert.ok(p.deliveries.every(d=>d.contentSnapshot.contentText.includes('https://factsport.com/matches')));
 }
});
test('first-publication article summaries use separate voices and second accounts prefer the actual article lead',()=>{
 const release={eligible:true,articleId:id(101),revisionId:id(102),slug:'city-liverpool',title:'City and Liverpool meet',excerpt:'Manchester City and Liverpool meet in the Premier League with important points at stake.',bodyMarkdown:'Liverpool visit Manchester City in a league fixture that brings two established rivals together.'};
 const p=planPublishedArticleShares({origin:'manual',runs:[],release,channels,routes:channels.map(c=>({channel_id:c.id,kind:'morning_preview',is_enabled:true,include_cover:false})),cover:null,nowMs});
 assert.equal(p.length,8); // Make routes are not verified for article sharing.
 distinct(p.map(d=>d.contentText));
 assert.match(p.find(d=>d.channelId===id(1)).contentText,/Manchester City and Liverpool meet/);
 assert.match(p.find(d=>d.channelId===id(2)).contentText,/Liverpool visit Manchester City/);
 assert.ok(p.every(d=>d.linkUrl==='https://factsport.com/news/city-liverpool'));
});

test('legacy CTA and LINK placeholders render one canonical URL, not two',()=>{
 const p=plan('kickoff',{...oldMatch,status:'SCHEDULED'},oldMatch,[{channel_id:id(1),event_key:'kickoff',template_text:'Kickoff: [HOME] vs [AWAY]\n[CTA]\n[LINK]\n[HASHTAGS]'}]);
 const x=p.deliveries.find(d=>d.channelId===id(1)).contentSnapshot;
 assert.equal(x.contentText.split(x.linkUrl).length,2);
 assert.match(x.contentText,/Follow the match centre/);
 assert.ok(x.artworkSpec);
});

test('short legacy templates retain long fixture goal facts within X limits and penalty identifies both teams',()=>{
 const home='Borussia Monchengladbach',away='Bayer Leverkusen';
 const base={...oldMatch,home_team:home,away_team:away,league:'Bundesliga'};
 const goal={...base,home_score:1,match_events:[{id:'goal1',type:'goal',team:'home',player:'Synthetic Player With Long Name',time:'12'}]};
 const templates=[1,2].map(n=>({channel_id:id(n),event_key:'goals',template_text:'Live football score update: [HOME] [H_SCORE] - [A_SCORE] [AWAY]\n[STATUS]\n[SCORER]\n[CTA]\n[LINK]\n[HASHTAGS]'}));
 const p=planMatchSocialDeliveries({oldMatch:base,newMatch:goal,settings,channels:channels.slice(0,2),routes:channels.slice(0,2).map(c=>({channel_id:c.id,event_key:'goals',is_enabled:true})),templates,vipTeams:[{display_name:home,is_enabled:true}],vipLeagues:[],nowMs});
 assert.equal(p.deliveries.length,2);
 distinct(p.deliveries.map(d=>d.contentSnapshot.contentText));
 for(const d of p.deliveries){assert.match(d.contentSnapshot.contentText,/Synthetic Player With Long Name/);assert.ok(d.contentSnapshot.contentText.length<=250);}
 const penalty=plan('penalty_awarded',oldMatch,{...oldMatch,match_events:[{id:'pen1',type:'penalty_awarded',time:'12'}]},[{channel_id:id(3),event_key:'penalty_awarded',template_text:'Penalty awarded at [TIME]\n[CTA]\n[LINK]'}]);
 const fb=penalty.deliveries.find(d=>d.channelId===id(3)).contentSnapshot.contentText;
 assert.match(fb,/Man City/);assert.match(fb,/Liverpool/);
});

test('oversized captions with all required hashtags still trigger compact fallback',()=>{
 const tags=matchHashtagGroups(oldMatch).primary.join(' ');
 assert.equal(appendMatchHashtags('A'.repeat(250)+' '+tags,oldMatch,250),null);
 const compact=appendMatchHashtags('Goal update '+tags,oldMatch,250);
 assert.ok(compact&&compact.length<=250);
});
