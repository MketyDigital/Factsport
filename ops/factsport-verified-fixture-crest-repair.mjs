// M426 fixture recovery: exact league-scoped roster evidence, missing slots only.
import postgres from 'postgres';
import {sameTeamIdentity} from '../lib/ingestion/factsport-team-identity.mjs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS as codes} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {approvedCrestSource} from '../lib/media/team-crest-source.mjs';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
const blank=v=>v==null||String(v).trim()==='';
function normalize(c){
 if(!c||c.state!=='verified_candidate'||c.provider!=='espn'||!Object.hasOwn(codes,c.league)||typeof c.team!=='string'||!c.team.trim()||c.team.length>200||typeof c.providerName!=='string'||!sameTeamIdentity(c.team,c.providerName)||!/^\d{1,15}$/.test(String(c.providerId)))return null;
 const allowed=c.league==='FA Cup'?['eng.fa','eng.1','eng.2','eng.3','eng.4']:c.league==='Coupe de France'?['fra.coupe_de_france','fra.1','fra.2','fra.3']:[codes[c.league]];
 const crest=approvedCrestSource(c.crest);
 if(!crest||new URL(crest).hostname!=='a.espncdn.com'||!Array.isArray(c.evidenceLeagues)||!c.evidenceLeagues.length||!c.evidenceLeagues.every(x=>allowed.includes(x)))return null;
 return {league:c.league,team:c.team,providerId:String(c.providerId),crest};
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
  if(input.mode!==mode||input.sourceRun!==49962272628||!Array.isArray(input.candidates)||input.candidates.length!==13)return reply({ok:false,error:'evidence_bound'},400);
  const candidates=input.candidates.map(normalize);
  if(candidates.some(c=>!c)||new Set(candidates.map(c=>JSON.stringify([c.league,c.team]))).size!==13)return reply({ok:false,error:'evidence_identity'},400);
  phase='database_connect';
  sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:20,idle_timeout:5});
  await sql`SELECT 1 AS ready`;
  phase='transaction_begin';
  const report=await sql.begin(async tx=>{
   if(mode==='preview')await tx`SET TRANSACTION READ ONLY`;
   await tx`SET LOCAL statement_timeout='20s'`;
   await tx`SET LOCAL lock_timeout='3s'`;
   phase='role_identity';
   const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_schedule_writer'
   AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
   AND has_column_privilege(current_user,'public.matches','home_logo','UPDATE')
   AND has_column_privilege(current_user,'public.matches','away_logo','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','home_score','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','away_score','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','points_distributed','UPDATE')
   AND NOT has_table_privilege(current_user,'public.matches','DELETE') AS ok`;
   if(!identity?.ok)throw Error('identity');
   phase='current_rows';
   const leagues=JSON.stringify([...new Set(candidates.map(c=>c.league))]);
   const rows=await tx`SELECT id::text,league,home_team,away_team,match_date,home_logo,away_logo
    FROM public.matches WHERE league=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagues}::text::jsonb)))
    AND match_date>=now()-interval '2 days' AND match_date<now()+interval '35 days'
    ORDER BY match_date,id LIMIT 2501`;
   if(rows.length>2500)throw Error('row_bound');
   const found=new Set(),eligible=new Set(),plans=[],details=[];
   let existingPreserved=0,identityMismatch=0,missingSlots=0,updated=0;
   phase='compare_identities';
   for(const r of rows){
    const p={id:r.id,league:r.league,home_team:r.home_team,away_team:r.away_team,match_date:r.match_date,home:null,away:null};
    for(const side of ['home','away']){
     const matching=candidates.filter(c=>c.league===r.league&&c.team===r[side+'_team']);
     if(!matching.length)continue;
     if(matching.length!==1){identityMismatch++;continue;}
     const c=matching[0],k=JSON.stringify([c.league,c.team]);found.add(k);
     if(!blank(r[side+'_logo'])){existingPreserved++;continue;}
     eligible.add(k);missingSlots++;p[side]=c.crest;
    }
    if(p.home||p.away)plans.push(p);
   }
   for(const c of candidates){const k=JSON.stringify([c.league,c.team]);details.push({league:c.league,team:c.team,state:eligible.has(k)?'eligible':found.has(k)?'existing_preserved':'not_current'});}
   const counts={candidates:candidates.length,eligible:eligible.size,existingPreserved,notCurrent:candidates.length-found.size,identityMismatch,missingSlots,plannedRows:plans.length,updated,updatedSlots:0};
   if(mode==='apply'&&identityMismatch)return {ok:false,mode,sourceRun:input.sourceRun,identityVerified:true,counts,details,error:'identity_drift_no_writes'};
   if(mode==='apply'){
    phase='crest_update';
    for(const p of plans){
     const saved=await tx`UPDATE public.matches SET
      home_logo=CASE WHEN nullif(btrim(home_logo),'') IS NULL THEN coalesce(${p.home},home_logo) ELSE home_logo END,
      away_logo=CASE WHEN nullif(btrim(away_logo),'') IS NULL THEN coalesce(${p.away},away_logo) ELSE away_logo END
      WHERE id=${p.id}::uuid AND league=${p.league} AND home_team=${p.home_team} AND away_team=${p.away_team} AND match_date=${p.match_date}::timestamptz
      AND (${p.home}::text IS NULL OR nullif(btrim(home_logo),'') IS NULL)
      AND (${p.away}::text IS NULL OR nullif(btrim(away_logo),'') IS NULL)
      RETURNING id`;
     if(saved.length!==1)throw Error('concurrent_change');
     counts.updated++;counts.updatedSlots+=Number(!!p.home)+Number(!!p.away);
    }
   }
   phase='transaction_finish';
   return {ok:true,mode,sourceRun:input.sourceRun,identityVerified:true,counts,details};
  });
  return reply(report,report.ok?200:409);
 }catch(e){return reply({ok:false,error:['identity','concurrent_change','row_bound'].includes(e?.message)?e.message:'repair_failed',phase,kind:['TypeError','RangeError','SyntaxError','AbortError','TimeoutError','PostgresError','ConnectionError','Error'].includes(e?.name)?e.name:'other',transport:/timeout|timed out|connect_timeout/i.test(String(e?.message||'')+' '+String(e?.code||''))?'timeout':/connection|socket|closed|reset|network/i.test(String(e?.message||'')+' '+String(e?.code||''))?'connection':null,sqlState:/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null},409);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
