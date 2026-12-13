import test from 'node:test';
import assert from 'node:assert/strict';
import {planMatchSocialDeliveries} from '../lib/media/match-social-routing.mjs';

const id='11111111-1111-4111-8111-111111111111';
const meta='22222222-2222-4222-8222-222222222222';
const make='33333333-3333-4333-8333-333333333333';
const other='44444444-4444-4444-8444-444444444444';
const nowMs=Date.parse('2026-12-12T18:12:00Z');
const oldMatch={id,home_team:'Man City',away_team:'South FC',league:'Test League',status:'LIVE',home_score:0,away_score:0,match_date:'2026-12-12T18:00:00Z',match_events:[]};
const newMatch={...oldMatch,home_score:1,version:2,match_events:[{id:'goal-1',type:'goal',player:'Player A',time:'12'}]};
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
