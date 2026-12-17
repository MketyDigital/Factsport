// Independent leader refresh. Never touches competition standings, fixtures,
// scores, settlement, news or social outboxes. No provider key needed for ESPN.
import postgres from 'postgres';
import {COMPETITION_STATISTICS} from '../lib/media/competition-statistics.mjs';
import {normalizeEspnPlayerLeaders} from '../lib/ingestion/factsport-player-leaders.mjs';
import {createProviderReader} from './factsport-competition-sync.mjs';

const CODES=Object.keys(COMPETITION_STATISTICS);
// Keep each scheduled batch small and independent of the live-sports scheduler.
const SCHEDULES=Object.freeze({
 '10 2,14 * * *':CODES.slice(0,10),
 '20 2,14 * * *':CODES.slice(10,20),
 '30 2,14 * * *':CODES.slice(20,30),
});
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
async function authorized(request,env){
 const expected=env.FACTSPORT_PLAYER_STATS_SYNC_TOKEN,header=request.headers.get('Authorization')||'';
 if(typeof expected!=='string'||expected.length<32||expected.length>4096||!header.startsWith('Bearer ')||header.length>4103)return false;
 const encoder=new TextEncoder();
 const [a,b]=await Promise.all([expected,header.slice(7)].map(v=>crypto.subtle.digest('SHA-256',encoder.encode(v))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(a)[i]^new Uint8Array(b)[i];return diff===0;
}
function database(env){
 return postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:20,idle_timeout:5});
}
async function verifyWriter(sql){
 const [r]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_competition_app'
  AND pg_has_role(current_user,'factsport_v2_competition_writer','USAGE')
  AND has_table_privilege(current_user,'public.competition_player_stats','SELECT,INSERT,UPDATE')
  AND NOT has_table_privilege(current_user,'public.competition_player_stats','DELETE')
  AND NOT has_any_column_privilege(current_user,'public.matches','UPDATE')
  AND NOT has_table_privilege(current_user,'public.matches','DELETE')
  AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_player_stats' AND column_name='goals' AND is_nullable='YES')
  AND to_regclass('public.competition_player_stats_one_current_season_idx') IS NULL AS ok`;
 return r?.ok===true;
}
export async function savePlayerSnapshot(sql,snapshot){
 if(!snapshot||!Object.hasOwn(COMPETITION_STATISTICS,snapshot.leagueCode)||!snapshot.rows?.length)throw Error('invalid_snapshot');
 return sql.begin(async tx=>{
  await tx`SET LOCAL statement_timeout='20s'`;
  await tx`SET LOCAL lock_timeout='3s'`;
  // Serialize refreshes per competition; never replace an edition with an older one.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended('factsport-player-leaders:'||${snapshot.leagueCode}::text,0))`;
  const [prior]=await tx`SELECT max(season) AS season FROM public.competition_player_stats
    WHERE league_code=${snapshot.leagueCode} AND is_current=true`;
  if(prior?.season&&String(prior.season)>snapshot.season)return {state:'older_edition_preserved',rows:0};
  await tx`UPDATE public.competition_player_stats SET is_current=false,updated_at=now()
    WHERE league_code=${snapshot.leagueCode} AND is_current=true`;
  const payload=JSON.stringify(snapshot.rows);
  const saved=await tx`INSERT INTO public.competition_player_stats(
    league_code,league_name,season,player_id,player_name,team_id,team_name,team_short_name,team_crest,
    goals,assists,appearances,minutes_played,is_current,source,source_updated_at,updated_at)
    SELECT r.league_code,r.league_name,r.season,r.player_id,r.player_name,r.team_id,r.team_name,r.team_short_name,r.team_crest,
    r.goals,r.assists,r.appearances,r.minutes_played,true,r.source,now(),now()
    FROM jsonb_to_recordset(${payload}::text::jsonb) AS r(league_code text,league_name text,season text,player_id text,player_name text,team_id text,team_name text,team_short_name text,team_crest text,goals integer,assists integer,appearances integer,minutes_played integer,source text)
    ON CONFLICT(league_code,season,player_id) DO UPDATE SET league_name=excluded.league_name,
    player_name=excluded.player_name,team_id=excluded.team_id,team_name=excluded.team_name,team_short_name=excluded.team_short_name,
    team_crest=coalesce(excluded.team_crest,public.competition_player_stats.team_crest),
    goals=excluded.goals,assists=excluded.assists,appearances=excluded.appearances,minutes_played=excluded.minutes_played,
    is_current=true,source=excluded.source,source_updated_at=now(),updated_at=now()
    RETURNING player_id`;
  if(saved.length!==snapshot.rows.length)throw Error('snapshot_row_mismatch');
  return {state:'updated',rows:saved.length};
 });
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sqlState=e=>/^[A-Z0-9]{5}$/.test(String(e?.code||''))?e.code:null;
const transport=e=>/timeout|timed out/i.test(String(e?.code||'')+' '+String(e?.message||''))?'timeout':/connect|socket|network|closed|terminated/i.test(String(e?.code||'')+' '+String(e?.message||''))?'connection':'unclassified';
const close=async sql=>{if(sql)try{await sql.end({timeout:1});}catch{}};
// Every retry is strictly before any write transaction. A failed identity check
// never retries. Fresh connections avoid reusing a broken Hyperdrive socket.
export async function openVerifiedWriter(env,{connect=database,probe=verifyWriter,pause=sleep,attempts=3}={}){
 let failure={ok:false,error:'database_readiness_failed',phase:'database_connect',sqlState:null,transport:null};
 for(let attempt=1;attempt<=attempts;attempt++){
  let sql;
  try{
   sql=connect(env);
   await sql`SELECT 1 AS ready`;
   if(!await probe(sql)){
    await close(sql);
    return {ok:false,error:'writer_identity',phase:'role_identity',attempts:attempt};
   }
   return {ok:true,sql,attempts:attempt};
  }catch(e){
   failure={ok:false,error:'database_readiness_failed',phase:'database_connect_or_identity',sqlState:sqlState(e),transport:transport(e),attempts:attempt};
   await close(sql);
   if(attempt<attempts)await pause(1500*attempt);
  }
 }
 return failure;
}
function validCodes(codes){return Array.isArray(codes)&&codes.length>=1&&codes.length<=10&&new Set(codes).size===codes.length&&codes.every(c=>typeof c==='string'&&Object.hasOwn(COMPETITION_STATISTICS,c));}
// Authenticated aggregate-only inspection lets the release reconcile ambiguous
// earlier write attempts without performing a second write.
async function inspect(env,codes,since){
 const opened=await openVerifiedWriter(env);
 if(!opened.ok)return opened;
 try{
  const rows=await opened.sql`SELECT league_code,season,source,is_current,
    count(*)::integer AS rows,count(*) FILTER(WHERE goals>0)::integer AS goals,
    count(*) FILTER(WHERE assists>0)::integer AS assists,
    count(*) FILTER(WHERE updated_at>=${since}::timestamptz OR source_updated_at>=${since}::timestamptz)::integer AS changed
    FROM public.competition_player_stats
    WHERE league_code=ANY(ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(codes)}::text::jsonb)))
    GROUP BY league_code,season,source,is_current ORDER BY league_code,season,source,is_current`;
  return {ok:true,mode:'inspect',since,attempts:opened.attempts,rows};
 }catch(e){return {ok:false,error:'inspection_failed',phase:'database_read',sqlState:sqlState(e),transport:transport(e)};}
 finally{await close(opened.sql);}
}
async function refresh(env,codes,dryRun){
 // Retrieve and validate provider snapshots first, without holding a database
 // connection idle across network requests. The restricted writer is opened
 // only once snapshots are ready, then reused for this bounded batch.
 const get=createProviderReader({spacingMs:1500}),prepared=[],competitions=[];
 for(const code of codes){
  const [,slug]=COMPETITION_STATISTICS[code];
  try{
   const response=await get('https://site.api.espn.com/apis/site/v2/sports/soccer/'+slug+'/statistics');
   const snapshot=response.ok?normalizeEspnPlayerLeaders(response.payload,code):null;
   if(!snapshot){
    const knownUnavailable=code==='CDF'&&response.ok&&response.payload?.league?.slug===slug&&(!Array.isArray(response.payload.stats)||response.payload.stats.length===0);
    competitions.push({code,state:knownUnavailable?'provider_no_leaderboards':'provider_unavailable_or_invalid',http:response.status});
    continue;
   }
   prepared.push({code,snapshot});
  }catch(e){competitions.push({code,state:'provider_unavailable_or_invalid'});}
 }
 if(competitions.some(c=>c.state==='provider_unavailable_or_invalid'))return {ok:false,error:'provider_validation',phase:'provider',dryRun,competitions};
 const opened=await openVerifiedWriter(env);
 if(!opened.ok)return {...opened,dryRun,competitions};
 try{
  for(const [index,{code,snapshot}] of prepared.entries()){
   try{
    const saved=dryRun?{state:'validated',rows:snapshot.rows.length}:await savePlayerSnapshot(opened.sql,snapshot);
    competitions.push({code,season:snapshot.season,...saved,goals:snapshot.rows.filter(x=>x.goals>0).length,assists:snapshot.rows.filter(x=>x.assists>0).length});
   }catch(e){
    competitions.push({code,state:'write_outcome_unverified',phase:'transaction',sqlState:sqlState(e),transport:transport(e)});
    for(const later of prepared.slice(index+1))competitions.push({code:later.code,state:'not_attempted'});
    return {ok:false,error:'snapshot_write_failed',phase:'transaction',dryRun,attempts:opened.attempts,competitions};
   }
  }
  return {ok:true,dryRun,attempts:opened.attempts,competitions};
 }finally{await close(opened.sql);}
}
export default {
 async scheduled(controller,env){
  const codes=SCHEDULES[controller.cron];
  if(!codes)throw Error('unexpected_schedule');
  const result=await refresh(env,codes,false);
  console.log(JSON.stringify(result));
  if(!result.ok)throw Error('player_stats_refresh_failed');
 },
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/__internal/player-stats-sync'||request.method!=='POST'||!await authorized(request,env))return new Response('Not found',{status:404});
  try{
   const body=await request.json();
   const codes=body?.competitions??(body?.competition?[body.competition]:null);
   if(!validCodes(codes))return reply({ok:false,error:'invalid_request'},400);
   if(body.mode==='inspect'){
    if(typeof body.since!=='string'||!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(body.since)||!Number.isFinite(Date.parse(body.since))||Date.parse(body.since)>Date.now())return reply({ok:false,error:'invalid_inspection_cutoff'},400);
    const result=await inspect(env,codes,body.since);
    return reply(result,result.ok?200:503);
   }
   if(typeof body.dryRun!=='boolean'||body.mode!==undefined)return reply({ok:false,error:'invalid_request'},400);
   const result=await refresh(env,codes,body.dryRun);
   return reply(result,result.ok?200:503);
  }catch(e){return reply({ok:false,error:'stats_sync_failed',sqlState:/^[A-Z0-9]{5}$/.test(String(e?.code||''))?e.code:null},503);}
 }
};
