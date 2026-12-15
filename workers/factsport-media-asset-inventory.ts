// Disposable restricted reader + R2 inventory. No match, social or identity writes.
import postgres from 'postgres';
import {approvedCrestSource} from '../lib/media/team-crest-source.mjs';
import {getStoredTeamCrest,type Bucket} from '../lib/media/team-crest-store';
type Env={FACTSPORT_HYPERDRIVE:{connectionString:string};FACTSPORT_MEDIA_BUCKET:Bucket;INVENTORY_TOKEN:string};
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function authorized(req:Request,env:Env){
 const token=req.headers.get('authorization')||'';
 if(!/^[a-f0-9]{64}$/.test(env.INVENTORY_TOKEN||'')||!/^Bearer [a-f0-9]{64}$/.test(token))return false;
 const enc=new TextEncoder(),[a,b]=await Promise.all([env.INVENTORY_TOKEN,token.slice(7)].map(s=>crypto.subtle.digest('SHA-256',enc.encode(s))));
 const x=new Uint8Array(a),y=new Uint8Array(b);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;
}
export default {async fetch(req:Request,env:Env){
 const path=new URL(req.url).pathname;
 if(req.method!=='POST'||!['/inventory','/warm'].includes(path)||!await authorized(req,env))return respond({ok:false},404);
 const sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
 try{
 const [identity]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_reader' AND NOT has_table_privilege(current_user,'public.matches','UPDATE') AS ok`;
 if(identity?.ok!==true)throw Error('reader_identity');
 const teams=await sql`SELECT DISTINCT league,team,logo FROM (
   SELECT league,home_team AS team,home_logo AS logo FROM public.matches
   UNION ALL SELECT league,away_team AS team,away_logo AS logo FROM public.matches
   UNION ALL SELECT league_name AS league,team_name AS team,team_crest AS logo FROM public.public_competition_standings
 ) inventory WHERE team IS NOT NULL ORDER BY league,team,logo LIMIT 20001`;
 if(teams.length>20000)throw Error('inventory_bound_exceeded');
 const sources=Array.from(new Set(teams.map(row=>approvedCrestSource(row.logo)).filter((s):s is string=>Boolean(s)))).sort();
 const identities=new Map<string,boolean>();
 for(const row of teams){const key=JSON.stringify([row.league,row.team]);identities.set(key,Boolean(identities.get(key)||approvedCrestSource(row.logo)));}
 if(path==='/inventory'){
  const editions=await sql`SELECT league,coalesce(season,'unknown') AS season,count(*)::int AS matches,
  count(*) FILTER(WHERE final_result_verified_at IS NOT NULL AND home_score IS NOT NULL AND away_score IS NOT NULL)::int AS verified_results,
  count(*) FILTER(WHERE home_logo IS NOT NULL AND away_logo IS NOT NULL)::int AS with_both_crests
  FROM public.matches GROUP BY league,season ORDER BY league,season DESC LIMIT 300`;
  const standings=await sql`SELECT league_name,season,count(*)::int AS rows,max(source_updated_at) AS updated_at
  FROM public.public_competition_standings GROUP BY league_name,season ORDER BY league_name,season DESC`;
  return respond({ok:true,teams:identities.size,teamsWithoutApprovedSource:Array.from(identities.values()).filter(v=>!v).length,approvedSources:sources.length,editions,standings,providerMessagesSent:0});
 }
 const raw=await req.text();if(raw.length>512)return respond({ok:false,error:'invalid_request'},400);
 const input=JSON.parse(raw),cursor=input.cursor??'';
 if(typeof cursor!=='string'||cursor.length>300||cursor&&!approvedCrestSource(cursor))return respond({ok:false,error:'invalid_cursor'},400);
 const batch=sources.filter(s=>s>cursor).slice(0,12);
 const receipts=await Promise.all(batch.map(async source=>{
   let reason='unconfirmed';
   const crest=await getStoredTeamCrest(env.FACTSPORT_MEDIA_BUCKET,source,async known=>known===source,true,code=>{reason=code;});
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source))),b=>b.toString(16).padStart(2,'0')).join('');
   const stored=await env.FACTSPORT_MEDIA_BUCKET.get('team-crests/v1/'+hash);
   return {stored:Boolean(crest&&stored),raster:Boolean(crest&&stored&&['image/png','image/jpeg'].includes(crest.type)),reason:crest&&stored?'confirmed':reason,provider:new URL(source).hostname};
 }));
 const reasons:Record<string,number>={};
 for(const item of receipts){const key=item.provider+':'+item.reason;reasons[key]=(reasons[key]||0)+1;}
 const next=batch.at(-1)||cursor;
 return respond({ok:true,attempted:batch.length,stored:receipts.filter(r=>r.stored).length,raster:receipts.filter(r=>r.raster).length,reasons,nextCursor:next,done:batch.length<12,providerMessagesSent:0});
 }catch{return respond({ok:false,error:'inventory_or_cache_unconfirmed'},503);}finally{await sql.end().catch(()=>{});}
}};
