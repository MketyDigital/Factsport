// M426: bounded, evidence-bound, data-only standings crest repair.
// Copied into the exact deployed v2 workers directory for its reviewed imports.
import postgres from 'postgres';
import {sameTeamIdentity} from '../lib/ingestion/factsport-team-identity.mjs';
import {approvedCrestSource} from '../lib/media/team-crest-source.mjs';

const codes={PL:'eng.1',PD:'esp.1',BL1:'ger.1',SA:'ita.1',FL1:'fra.1',CL:'uefa.champions',PPL:'por.1',DED:'ned.1',ELC:'eng.2',BSA:'bra.1'};
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
const short=(v,n=200)=>typeof v==='string'&&v.length>0&&v.length<=n;
const blank=v=>v==null||String(v).trim()==='';
const key=x=>JSON.stringify([x.league_code,x.season,x.match_group,x.team_id]);
function normalize(c){
 if(!c||c.state!=='verified_candidate'||!Object.hasOwn(codes,c.code)||!short(String(c.teamId??''),80)||!/^\d{4}$/.test(String(c.season))||typeof c.group!=='string'||c.group.length>100||!short(c.team)||!short(c.providerName)||!/^\d{1,15}$/.test(String(c.providerId))||!['football-data','espn'].includes(c.provider))return null;
 const crest=approvedCrestSource(c.crest);
 if(!crest)return null;
 const teamId=String(c.teamId),providerId=String(c.providerId);
 if(c.provider==='football-data'&&(teamId!==providerId||new URL(crest).hostname!=='crests.football-data.org'))return null;
 if(c.provider==='espn'&&(new URL(crest).hostname!=='a.espncdn.com'||!Array.isArray(c.evidenceLeagues)||c.evidenceLeagues.length!==1||c.evidenceLeagues[0]!==codes[c.code]||(teamId.startsWith('espn:')&&teamId!=='espn:'+providerId)))return null;
 return {league_code:c.code,season:String(c.season),match_group:c.group,team_id:teamId,team_name:c.team,provider_name:c.providerName,crest};
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method!=='POST'||url.pathname!=='/repair'||!env.REPAIR_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.REPAIR_TOKEN)return new Response('Not found',{status:404});
 const mode=env.REPAIR_MODE;
 if(!['preview','apply'].includes(mode))return reply({ok:false,error:'mode'},409);
 let sql,phase='evidence_validation';
 try{
  const raw=await request.text();
  if(raw.length>150000)return reply({ok:false,error:'payload_bound'},400);
  const input=JSON.parse(raw);
  if(input.mode!==mode||input.sourceRun!==49962272628||!Array.isArray(input.candidates)||input.candidates.length!==80)return reply({ok:false,error:'evidence_bound'},400);
  const candidates=input.candidates.map(normalize);
  if(candidates.some(c=>!c)||new Set(candidates.map(key)).size!==80)return reply({ok:false,error:'evidence_identity'},400);
  phase='database_connect';
  sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:20,idle_timeout:5});
  // Establish the connection before opening a transaction, with no writes.
  await sql`SELECT 1 AS ready`;
  phase='transaction_begin';
  const report=await sql.begin(async tx=>{
   phase='transaction_settings';
   if(mode==='preview')await tx`SET TRANSACTION READ ONLY`;
   await tx`SET LOCAL statement_timeout='20s'`;
   await tx`SET LOCAL lock_timeout='3s'`;
   phase='role_identity';
   const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_competition_app'
      AND pg_has_role(current_user,'factsport_v2_competition_writer','USAGE')
      AND has_column_privilege(current_user,'public.competition_standings','team_crest','UPDATE')
      AND NOT has_any_column_privilege(current_user,'public.matches','UPDATE')
      AND NOT has_table_privilege(current_user,'public.matches','DELETE')
      AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)) AS ok`;
   if(!identity?.ok)throw Error('identity');
   const payload=JSON.stringify(candidates);
   phase='current_rows';
   const rows=mode==='apply'?await tx`
    SELECT s.league_code,s.season,s.match_group,s.team_id,s.team_name,s.team_short_name,s.team_crest
    FROM public.competition_standings s JOIN jsonb_to_recordset(${payload}::text::jsonb) AS c(league_code text,season text,match_group text,team_id text)
    USING(league_code,season,match_group,team_id) WHERE s.is_current=true FOR UPDATE OF s`:await tx`
    SELECT s.league_code,s.season,s.match_group,s.team_id,s.team_name,s.team_short_name,s.team_crest
    FROM public.competition_standings s JOIN jsonb_to_recordset(${payload}::text::jsonb) AS c(league_code text,season text,match_group text,team_id text)
    USING(league_code,season,match_group,team_id) WHERE s.is_current=true`;
   phase='compare_identities';
   const found=new Map(rows.map(r=>[key(r),r]));
   const eligible=[],details=[];
   for(const c of candidates){
    const r=found.get(key(c));
    let state;
    if(!r)state='not_current';
    else if(r.team_name!==c.team_name||![r.team_name,r.team_short_name].some(n=>typeof n==='string'&&sameTeamIdentity(n,c.provider_name)))state='identity_mismatch';
    else if(!blank(r.team_crest))state='existing_preserved';
    else{state='eligible';eligible.push(c);}
    details.push({code:c.league_code,team:c.team_name,state});
   }
   const counts={candidates:candidates.length,eligible:eligible.length,existingPreserved:details.filter(x=>x.state==='existing_preserved').length,notCurrent:details.filter(x=>x.state==='not_current').length,identityMismatch:details.filter(x=>x.state==='identity_mismatch').length,updated:0};
   const blocked=counts.notCurrent+counts.identityMismatch;
   if(mode==='apply'&&blocked)return {ok:false,mode,sourceRun:input.sourceRun,identityVerified:true,counts,details,error:'identity_drift_no_writes'};
   if(mode==='apply'&&eligible.length){
    phase='crest_update';
    const changes=JSON.stringify(eligible);
    const updated=await tx`UPDATE public.competition_standings s SET team_crest=c.crest
     FROM jsonb_to_recordset(${changes}::text::jsonb) AS c(league_code text,season text,match_group text,team_id text,team_name text,crest text)
     WHERE s.league_code=c.league_code AND s.season=c.season AND s.match_group=c.match_group AND s.team_id=c.team_id
     AND s.team_name=c.team_name AND s.is_current=true AND nullif(btrim(s.team_crest),'') IS NULL
     RETURNING s.team_id`;
    if(updated.length!==eligible.length)throw Error('concurrent_change');
    counts.updated=updated.length;
   }
   phase='transaction_finish';
   return {ok:true,mode,sourceRun:input.sourceRun,identityVerified:true,counts,details};
  });
  return reply(report,report.ok?200:409);
 }catch(e){return reply({ok:false,error:['identity','concurrent_change'].includes(e?.message)?e.message:'repair_failed',phase,kind:['TypeError','RangeError','SyntaxError','AbortError','TimeoutError','PostgresError','ConnectionError','Error'].includes(e?.name)?e.name:'other',transport:/timeout|timed out|connect_timeout/i.test(String(e?.message||'')+' '+String(e?.code||''))?'timeout':/connection|socket|closed|reset|network/i.test(String(e?.message||'')+' '+String(e?.code||''))?'connection':null,sqlState:/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null},409);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
