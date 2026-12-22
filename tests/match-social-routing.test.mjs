import test from 'node:test';
import assert from 'node:assert/strict';
import {planMatchSocialDeliveries} from '../lib/media/match-social-routing.mjs';

const id='11111111-1111-4111-8111-111111111111';
const meta='22222222-2222-4222-8222-222222222222';
const make='33333333-3333-4333-8333-333333333333';
const other='44444444-4444-4444-8444-444444444444';
const nowMs=Date.parse('2026-12-12T18:12:00Z');
const oldMatch={id,home_team:'Man City',away_team:'South FC',league:'Test League',status:'LIVE',home_score:0,away_score:0,match_date:'2026-12-12T18:00:00Z',match_events:[]};
const newMatch={...oldMatch,home_score:1,version:2,match_events:[{id:'goal-1',type:'goal',player:'Player A',time:'12',team:'home'}]};
const channels=[{id:meta,channel_key:'fb1',provider:'meta',is_enabled:true,supports_media:true,surface_scope:'public_media'},{id:make,channel_key:'make1',provider:'make',is_enabled:true,supports_media:false,surface_scope:'public_media'},{id:other,channel_key:'fb2',provider:'meta',is_enabled:false,supports_media:true,surface_scope:'public_media'}];
const routes=channels.map(c=>({channel_id:c.id,event_key:'goals',is_enabled:true}));
const settings={is_enabled:true,images_enabled:true,timezone:'UTC',frontend_base_url:'https://factsport.com',fallback_first_match_when_no_vip_today:true};
const input={oldMatch,newMatch,channels,routes,settings,nowMs,vipTeams:[{display_name:'Manchester City',is_enabled:true}],vipLeagues:[],dayMatches:[newMatch],dayMatchesComplete:true};

test('canonical alias VIP routing, stable channel identities and artwork capability',()=>{
 const plan=planMatchSocialDeliveries(input);
 assert.equal(plan.reason,'planned');
 assert.equal(plan.event.policySnapshot.audience,'vip');
 assert.equal(plan.event.eventType,'goals');
 assert.equal(plan.deliveries.length,2);
 assert.equal(plan.deliveries[0].contentSnapshot.artworkSpec.type,'goal');
 assert.equal(plan.deliveries[1].contentSnapshot.artworkSpec,null);
 assert.match(plan.deliveries[0].contentSnapshot.contentText,/Man City 1 – 0 South FC/);
 assert.equal(plan.deliveries[0].idempotencyKey,plan.event.dedupeKey+':'+meta);
 assert.deepEqual(plan,planMatchSocialDeliveries(input));
});

test('global and per-channel switches, scope and image opt-in remain mandatory',()=>{
 assert.equal(planMatchSocialDeliveries({...input,settings:{...settings,is_enabled:false}}).reason,'automation_disabled');
 assert.equal(planMatchSocialDeliveries({...input,channels:channels.map(c=>({...c,surface_scope:'private_prediction'}))}).reason,'no_eligible_route');
 assert.equal(planMatchSocialDeliveries({...input,routes:[]}).reason,'no_eligible_route');
 assert.ok(planMatchSocialDeliveries({...input,settings:{...settings,images_enabled:false}}).deliveries.every(d=>d.contentSnapshot.artworkSpec===null));
});

test('only first fixture is fallback and complete daily snapshot is mandatory',()=>{
 const fallback={...input,vipTeams:[]};
 assert.equal(planMatchSocialDeliveries(fallback).event.policySnapshot.audience,'first_fixture_fallback');
 assert.equal(planMatchSocialDeliveries({...fallback,dayMatchesComplete:false}).reason,'fallback_unavailable');
 const earlier={...oldMatch,id:other,match_date:'2026-12-12T15:00:00Z',home_team:'Other'};
 assert.equal(planMatchSocialDeliveries({...fallback,dayMatches:[newMatch,earlier]}).reason,'not_first_fixture');
 assert.equal(planMatchSocialDeliveries({...fallback,vipTeams:[{display_name:'Arsenal',is_enabled:true}],dayMatches:[newMatch,{...earlier,home_team:'Arsenal'}]}).reason,'vip_fixture_exists');
});

test('lineup route remains restricted even when an unauthorized legacy route is enabled',()=>{
 const eleven=Array.from({length:11},(_,i)=>({name:'Player '+i}));
 const p=planMatchSocialDeliveries({...input,newMatch:{...oldMatch,lineups:{home:eleven,away:eleven}},channels:channels.map(c=>({...c,is_enabled:true})),routes:channels.map(c=>({channel_id:c.id,event_key:'lineups',is_enabled:true}))});
 assert.equal(p.reason,'planned');
 assert.deepEqual(p.deliveries.map(d=>d.channelId),[meta,make]);
 assert.match(p.deliveries[0].contentSnapshot.contentText,/Starting XI/);
});

test('verified final only, canonical link, stale transitions and unsafe template rejected',()=>{
 const f={...newMatch,status:'FT',home_score:2};
 assert.equal(planMatchSocialDeliveries({...input,newMatch:f}).reason,'unverified_final');
 const final=planMatchSocialDeliveries({...input,newMatch:{...f,final_result_provider:'espn',final_result_verified_at:'2026-12-12T18:12:00Z'},routes:channels.map(c=>({channel_id:c.id,event_key:'fulltime',is_enabled:true}))});
 assert.equal(final.reason,'planned');
 assert.equal(planMatchSocialDeliveries({...input,settings:{...settings,frontend_base_url:'https://other.example'}}).reason,'invalid_public_base');
 assert.equal(planMatchSocialDeliveries({...input,nowMs:nowMs+86400000}).reason,'outside_live_window');
 const p=planMatchSocialDeliveries({...input,templates:[{channel_id:meta,event_key:'goals',template_text:'Bet now [LINK]'}]});
 assert.deepEqual(p.deliveries.map(d=>d.channelId),[make]);
});

test('event and per-channel plans persist atomically and duplicate events do not fan out again',async()=>{
 const {persistMatchSocialPlan}=await import('../lib/media/persist-match-social-plan.mjs');
 const plan=planMatchSocialDeliveries(input);
 const statements=[];
 const sql={begin:async work=>work(async(strings,...values)=>{
   const statement=strings.join('?'); statements.push({statement,values});
   return statement.includes('INSERT INTO public.media_social_match_events')?[{id:other}]:[];
 })};
 assert.deepEqual(await persistMatchSocialPlan(sql,plan),{status:'queued',deliveries:2});
 assert.equal(statements.length,3);
 assert.match(statements[0].statement,/ON CONFLICT DO NOTHING/);
 assert.ok(statements.slice(1).every(s=>s.statement.includes('media_social_match_deliveries')));
 let duplicateCalls=0;
 const duplicate={begin:async work=>work(async()=>{duplicateCalls++;return []})};
 assert.deepEqual(await persistMatchSocialPlan(duplicate,plan),{status:'duplicate',deliveries:0});
 assert.equal(duplicateCalls,1);
 const invalid={...plan,deliveries:[plan.deliveries[0],plan.deliveries[0]]};
 await assert.rejects(()=>persistMatchSocialPlan(sql,invalid),/invalid_social_event_plan/);
});

test('first provider-verified final can follow provisional terminal state without duplicate correction',()=>{
 const f={...newMatch,status:'FT',home_score:2,away_score:0};
 const verified={...f,final_result_provider:'espn',final_result_verified_at:'2026-12-12T18:12:00Z'};
 const finalRoutes=channels.map(c=>({channel_id:c.id,event_key:'fulltime',is_enabled:true}));
 assert.equal(planMatchSocialDeliveries({...input,oldMatch:f,newMatch:verified,routes:finalRoutes}).event.eventType,'fulltime');
 assert.equal(planMatchSocialDeliveries({...input,oldMatch:verified,newMatch:{...verified,home_score:3},routes:finalRoutes}).reason,'no_event');
 assert.equal(planMatchSocialDeliveries({...input,newMatch:{...verified,home_score:null},routes:finalRoutes}).reason,'unverified_final');
});

test('capture processor uses one transaction, refuses wrong identity, and never replays stale transitions',async()=>{
 const {processNextMatchSocialTransition}=await import('../lib/media/process-match-social-transition.mjs');
 function mock({age=0,role='factsport_v2_media_automation_writer',capture=true,duplicate=false,failDelivery=false}={}){
   const statements=[];
   let committed=false;
   const sql={begin:async work=>{
     const result=await work(async(strings,...values)=>{
       const s=strings.join('?');statements.push({s,values});
       if(s.includes('current_database'))return [{database:'factsport_v2',role}];
       if(s.includes('SELECT capture_enabled'))return [{capture_enabled:capture}];
       if(s.includes('FROM public.media_social_automation_settings'))return [settings];
       if(s.includes('SELECT t.id::text'))return [{id:'1',old_snapshot:JSON.stringify(oldMatch),new_snapshot:JSON.stringify(newMatch),captured_at:new Date(nowMs-age).toISOString()}];
       if(s.includes('FROM public.media_social_channels'))return channels;
       if(s.includes('FROM public.media_social_event_routes'))return routes;
       if(s.includes('FROM public.media_social_event_templates'))return [];
       if(s.includes('FROM public.media_social_vip_teams'))return input.vipTeams;
       if(s.includes('FROM public.media_social_vip_leagues'))return [];
       if(s.includes('FROM public.matches'))return [newMatch];
       if(s.includes('INSERT INTO public.media_social_match_events'))return duplicate?[]:[{id:other}];
       if(failDelivery&&s.includes('INSERT INTO public.media_social_match_deliveries'))throw Error('delivery_insert_failed');
       return [];
     });committed=true;return result;
   }};
   return {sql,statements,get committed(){return committed}};
 }
 const a=mock();
 assert.deepEqual(await processNextMatchSocialTransition(a.sql,{nowMs}),{status:'queued',decision:'queued',deliveries:2});
 assert.equal(a.committed,true);
 assert.match(a.statements.find(x=>x.s.includes('SELECT t.id::text')).s,/FOR UPDATE OF t SKIP LOCKED/);
 assert.match(a.statements.at(-1).s,/UPDATE public.media_social_match_transitions/);
 const duplicate=mock({duplicate:true});
 assert.equal((await processNextMatchSocialTransition(duplicate.sql,{nowMs})).status,'duplicate');
 assert.ok(!duplicate.statements.some(x=>x.s.includes('INSERT INTO public.media_social_match_deliveries')));
 const stale=mock({age:16*60000});
 assert.equal((await processNextMatchSocialTransition(stale.sql,{nowMs})).decision,'stale_transition');
 assert.ok(!stale.statements.some(x=>x.s.includes('INSERT INTO')));
 const disabled=mock({capture:false});
 assert.equal((await processNextMatchSocialTransition(disabled.sql,{nowMs})).status,'disabled');
 const wrong=mock({role:'factsport_v2_espn_writer'});
 await assert.rejects(()=>processNextMatchSocialTransition(wrong.sql,{nowMs}),/invalid_media_automation_identity/);
 const failed=mock({failDelivery:true});
 await assert.rejects(()=>processNextMatchSocialTransition(failed.sql,{nowMs}),/delivery_insert_failed/);
 assert.equal(failed.committed,false);
 assert.ok(!failed.statements.some(x=>x.s.includes('UPDATE public.media_social_match_transitions')));
});

test('partial lineups cannot trigger and completed lineups can coexist with kickoff',()=>{
 const xi=side=>Array.from({length:11},(_,i)=>({name:side+' starter '+i,is_starter:true}));
 const home=xi('Home'),away=xi('Away'),bench={name:'Bench player',is_starter:false};
 const partial={home:[...home.slice(0,10),bench],away};
 const complete={home:[bench,...home],away:[bench,...away]};
 const pre={...oldMatch,status:'SCHEDULED',lineups:partial};
 const ready={...oldMatch,status:'LIVE',lineups:complete};
 const allRoutes=channels.flatMap(c=>['kickoff','lineups'].map(event_key=>({channel_id:c.id,event_key,is_enabled:true})));
 const a={...input,oldMatch:pre,newMatch:ready,routes:allRoutes};
 assert.equal(planMatchSocialDeliveries({...a,newMatch:{...ready,lineups:partial},onlyLineups:true}).reason,'no_event');
 const normal=planMatchSocialDeliveries(a);
 assert.equal(normal.event.eventType,'kickoff');
 const lineups=planMatchSocialDeliveries({...a,onlyLineups:true});
 assert.equal(lineups.event.eventType,'lineups');
 assert.match(lineups.deliveries[0].contentSnapshot.contentText,/Home starter 10/);
 assert.doesNotMatch(lineups.deliveries[0].contentSnapshot.contentText,/Bench player/);
 assert.equal(planMatchSocialDeliveries({...a,oldMatch:ready,onlyLineups:true}).reason,'no_event');
});
test('second-half restart has independent dedupe identity and label',()=>{
 const p=planMatchSocialDeliveries({...input,oldMatch:{...oldMatch,status:'HT'},newMatch:oldMatch,routes:channels.map(c=>({channel_id:c.id,event_key:'kickoff',is_enabled:true}))});
 assert.equal(p.event.eventKey,'kickoff_second_half');
 assert.match(p.deliveries[0].contentSnapshot.contentText,/Second-half kickoff/);
});

test('lineup artwork snapshots complete public starting players and reconstructs identically after JSONB key reordering',async()=>{
 const {matchArtworkSpec}=await import('../lib/media/visual-artwork.mjs');
 const {sameArtworkSpec,formationRows,lineupArtworkSnapshot}=await import('../lib/media/lineup-artwork.mjs');
 const xi=side=>Array.from({length:11},(_,i)=>({name:side+' Player '+i,number:String(i+1),is_starter:true,privateField:'not public'}));
 const roster={home:[...xi('Home'),{name:'Bench',is_starter:false}],away:xi('Away'),formations:{home:'4-3-3',away:'4-2-3-1'}};
 const before={...oldMatch,lineups:{home:[],away:[]}};
 const after={...oldMatch,lineups:roster};
 const plan=planMatchSocialDeliveries({...input,oldMatch:before,newMatch:after,routes:channels.map(c=>({channel_id:c.id,event_key:'lineups',is_enabled:true}))});
 assert.equal(plan.reason,'planned');
 const spec=plan.deliveries[0].contentSnapshot.artworkSpec;
 assert.equal(spec.lineup.home.players.length,11);
 assert.equal(spec.lineup.home.formation,'4-3-3');
 assert.equal(spec.lineup.away.players[10].number,'11');
 assert.doesNotMatch(JSON.stringify(plan),/privateField|Bench/);
 const rebuilt=matchArtworkSpec('lineups',plan.event.eventPayload.match);
 assert.ok(sameArtworkSpec(spec,rebuilt));
 assert.ok(sameArtworkSpec(spec,JSON.parse(JSON.stringify(rebuilt,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse()):v))));
 assert.equal(sameArtworkSpec(spec,{...rebuilt,lineup:{...rebuilt.lineup,home:{...rebuilt.lineup.home,formation:'3-4-3'}}}),false);
 assert.deepEqual(formationRows('4-2-3-1'),[1,4,2,3,1]);
 assert.equal(formationRows('4-4-4'),null);
 assert.equal(lineupArtworkSnapshot({...roster,home:xi('Home').slice(0,10)}),null);
 assert.equal(lineupArtworkSnapshot({...roster,formations:{home:'4-4-4'}}).home.formation,null);
});

test('long lineup default copy is compact on X but retains the match link and formation artwork',()=>{
 const xi=side=>Array.from({length:11},(_,i)=>({name:side+' Long Football Player '+i,is_starter:true}));
 const x={id:meta,channel_key:'buf_x1',provider:'buffer',is_enabled:true,supports_media:true,surface_scope:'public_media'};
 const plan=planMatchSocialDeliveries({...input,oldMatch:{...oldMatch,lineups:{}},newMatch:{...oldMatch,lineups:{home:xi('Home'),away:xi('Away'),formations:{home:'4-3-3',away:'4-4-2'}}},channels:[x],routes:[{channel_id:meta,event_key:'lineups',is_enabled:true}]});
 assert.equal(plan.reason,'planned');
 const post=plan.deliveries[0].contentSnapshot;
 assert.ok(post.contentText.length<=250);
 assert.match(post.contentText,/Starting lineups/);
 assert.ok(post.contentText.includes(post.linkUrl));
 assert.equal(post.artworkSpec.lineup.home.players.length,11);
 assert.equal(post.artworkSpec.lineup.away.players.length,11);
});

test('provider limits reject oversized custom templates without rewriting them',()=>{
 const x={...channels[0],channel_key:'buf_x1',provider:'buffer'};
 const tg={...channels[1],channel_key:'tg_public_1',provider:'telegram',supports_media:true,settings:{chat_ids:['-10012345']}};
 const selected=[x,tg];
 const configured=selected.map(c=>({channel_id:c.id,event_key:'goals',is_enabled:true}));
 const templates=[{channel_id:x.id,event_key:'goals',template_text:'a'.repeat(251)+' [LINK]'},{channel_id:tg.id,event_key:'goals',template_text:'b'.repeat(1025)+' [LINK]'}];
 assert.equal(planMatchSocialDeliveries({...input,channels:selected,routes:configured,templates}).reason,'no_eligible_route');
 const text=planMatchSocialDeliveries({...input,channels:selected,routes:configured,templates,settings:{...settings,images_enabled:false}});
 assert.deepEqual(text.deliveries.map(d=>d.channelId),[tg.id]);
 assert.equal(text.deliveries[0].contentSnapshot.artworkSpec,null);
});

test('goal poster snapshot reconstructs with the scoring side and verified player, including custom captions',async()=>{
 const {matchArtworkSpec}=await import('../lib/media/visual-artwork.mjs');
 const p=planMatchSocialDeliveries({...input,templates:[{channel_id:meta,event_key:'goals',template_text:'[HOME] [H_SCORE] – [A_SCORE] [AWAY] [LINK]'}]});
 const d=p.deliveries[0].contentSnapshot;
 assert.deepEqual(d.artworkSpec.goal,{side:'home',player:'Player A',time:'12',ownGoal:false});
 assert.deepEqual(d.artworkSpec,matchArtworkSpec('goals',p.event.eventPayload.match));
 assert.match(d.contentText,/GOAL — Man City — Player A/);
 assert.equal(matchArtworkSpec('goals',oldMatch).goal,undefined);
});

test('X posts use identity-safe team, competition and match tags and prefer lineup/kickoff artwork',async()=>{
 const x={...channels[0],channel_key:'buf_x1',provider:'buffer'};
 const before={...oldMatch,home_team:'Man City',away_team:'Liverpool',league:'Premier League',status:'SCHEDULED'};
 const after={...before,status:'LIVE'};
 const args={...input,oldMatch:before,newMatch:after,channels:[x],routes:[{channel_id:x.id,event_key:'kickoff',is_enabled:true}]};
 const p=planMatchSocialDeliveries(args);
 assert.equal(p.reason,'planned');
 const post=p.deliveries[0].contentSnapshot;
 assert.equal(post.artworkSpec.type,'kickoff');
 for(const tag of ['#ManCity','#LFC','#PL','#MCILIV'])assert.ok(post.contentText.includes(tag),tag);
 assert.ok(post.contentText.includes(post.linkUrl));
 const fallback=planMatchSocialDeliveries({...args,settings:{...settings,images_enabled:false}});
 assert.equal(fallback.reason,'planned');
 assert.equal(fallback.deliveries[0].contentSnapshot.artworkSpec,null);
 for(const tag of ['#ManCity','#LFC','#PL','#MCILIV'])assert.ok(fallback.deliveries[0].contentSnapshot.contentText.includes(tag));
 const g=planMatchSocialDeliveries({...input,channels:[x],routes:[{channel_id:x.id,event_key:'goals',is_enabled:true}]});
 assert.equal(g.deliveries[0].contentSnapshot.artworkSpec,null);
 assert.match(g.deliveries[0].contentSnapshot.contentText,/#ManCity/);
});
