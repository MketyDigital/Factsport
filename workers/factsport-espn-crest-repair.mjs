import postgres from 'postgres';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {linkedCrestEvidence,summaryCrestEvidence} from '../lib/ingestion/factsport-espn-crest-repair.mjs';
import {approvedCrestSource,teamCrestUrl} from '../lib/media/team-crest-source.mjs';
import {crestEvidenceLeagues,recoverTeamCrest} from '../lib/media/team-crest-recovery.mjs';
import {historicalTeamNameVariants} from '../lib/ingestion/factsport-team-identity.mjs';
import {reviewedCupCrestUrl,withReviewedCupCrests} from '../lib/ingestion/factsport-reviewed-cup-crests.mjs';
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
async function authorized(request,env){
 const token=String(env.REPAIR_TOKEN||''),supplied=request.headers.get('authorization')||'';
 if(!/^[a-f0-9]{64}$/.test(token)||!/^Bearer [a-f0-9]{64}$/.test(supplied))return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([token,supplied.slice(7)].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(a)[i]^new Uint8Array(b)[i];return diff===0;
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method!=='POST'||url.pathname!=='/repair'||!(await authorized(request,env)))return new Response('Not found',{status:404});
 const league=url.searchParams.get('league')||'';
 const inventory=url.searchParams.get('inventory')==='1';
 const history=url.searchParams.get('history')==='1';
 if(!inventory&&!history&&!Object.hasOwn(FACTSPORT_ESPN_SOCCER_COMPETITIONS,league))return json({ok:false,error:'league'},400);
 const dryRun=url.searchParams.get('apply')!=='1';
 let sql,phase='database_identity';
 try{
  sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:false,connect_timeout:10,idle_timeout:5});
  const [identity]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_schedule_writer'
   AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
   AND has_column_privilege(current_user,'public.matches','home_logo','UPDATE')
   AND has_column_privilege(current_user,'public.matches','away_logo','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','home_score','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','away_score','UPDATE')
   AND NOT has_column_privilege(current_user,'public.matches','points_distributed','UPDATE')
   AND NOT has_table_privilege(current_user,'public.matches','DELETE') AS ok`;
  if(!identity?.ok)return json({ok:false,error:'role_identity'},409);
  if(url.searchParams.get('probe')==='1')return json({ok:true,readinessOnly:true,writes:0});
  if(history){
   phase='history_diagnostic';
   if(!dryRun)return json({ok:false,error:'history_read_only'},400);
   const raw=await request.text();
   const ids=JSON.parse(raw||'{}').ids;
   if(!Array.isArray(ids)||!ids.length||ids.length>24||ids.some(id=>typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)))return json({ok:false,error:'history_ids'},400);
   const key=JSON.stringify([...new Set(ids)]);
   const fixtures=await sql`SELECT id::text,espn_id,league,home_team,away_team,match_date FROM public.matches
   WHERE id::text=ANY(ARRAY(SELECT jsonb_array_elements_text(${key}::text::jsonb))) ORDER BY match_date,id`;
   const [permissions]=await sql`SELECT has_column_privilege(current_user,'public.matches','final_result_provider','SELECT')
     AND has_column_privilege(current_user,'public.matches','final_result_verified_at','SELECT') AS provenance,
     has_table_privilege(current_user,'public.public_competition_standings','SELECT') AS standings`;
   const samples=[];
   for(const f of fixtures){
    const h=JSON.stringify(historicalTeamNameVariants(f.home_team)),a=JSON.stringify(historicalTeamNameVariants(f.away_team));
    const rows=await sql`SELECT id::text,espn_id,league,home_team,away_team,match_date,status,home_score,away_score
     FROM public.matches WHERE id<>${f.id}::uuid AND match_date<LEAST(${f.match_date}::timestamptz,now())
     AND ((lower(home_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${h}::text::jsonb))) AND lower(away_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${a}::text::jsonb))))
      OR (lower(home_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${a}::text::jsonb))) AND lower(away_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${h}::text::jsonb)))))
     ORDER BY match_date DESC,id DESC LIMIT 50`;
    let provenance=null;
    if(permissions.provenance&&rows.length){
     const keys=JSON.stringify(rows.map(r=>r.id));
     const result=await sql`SELECT final_result_provider AS provider,(final_result_verified_at IS NOT NULL) AS verified,count(*)::int AS count
     FROM public.matches WHERE id::text=ANY(ARRAY(SELECT jsonb_array_elements_text(${keys}::text::jsonb))) GROUP BY 1,2`;
     provenance=result;
    }
    samples.push({fixture:f,recorded:rows.length,completed:rows.filter(r=>['FT','FINISHED','AET'].includes(r.status)&&r.home_score!=null&&r.away_score!=null).length,provenance,meetings:rows.slice(0,5)});
   }
   return json({ok:true,dryRun:true,writes:0,permissions,samples});
  }
  if(inventory){
   phase='coverage_inventory';
   if(!dryRun)return json({ok:false,error:'inventory_read_only'},400);
   const groups=await sql`SELECT league,to_char(match_date AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,count(*)::int AS fixtures
   FROM public.matches WHERE match_date>=now()-interval '2 days' AND match_date<now()+interval '35 days'
   AND (home_logo IS NULL OR btrim(home_logo)='' OR away_logo IS NULL OR btrim(away_logo)='')
   GROUP BY 1,2 ORDER BY 2,1 LIMIT 1201`;
   if(groups.length>1200)return json({ok:false,error:'inventory_bound'},409);
   return json({ok:true,dryRun:true,groups,unsupported:groups.filter(g=>!Object.hasOwn(FACTSPORT_ESPN_SOCCER_COMPETITIONS,g.league)),writes:0});
  }
  const day=url.searchParams.get('day');
  let start=null,end=null;
  if(day!==null){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return json({ok:false,error:'day'},400);
   const value=Date.parse(day+'T00:00:00Z');
   if(!Number.isFinite(value)||new Date(value).toISOString().slice(0,10)!==day||value<Date.now()-3*86400000||value>Date.now()+35*86400000)return json({ok:false,error:'day_window'},400);
   start=new Date(value).toISOString();end=new Date(value+86400000).toISOString();
  }
  phase='fixture_read';
  const fixtures=await sql`SELECT id::text,espn_id,league,home_team,away_team,match_date,status,home_logo,away_logo FROM public.matches
    WHERE league=${league} AND match_date>=GREATEST(now()-interval '2 days',COALESCE(${start}::timestamptz,now()-interval '2 days'))
    AND match_date<LEAST(now()+interval '35 days',COALESCE(${end}::timestamptz,now()+interval '7 days'))
    AND (home_logo IS NULL OR btrim(home_logo)='' OR away_logo IS NULL OR btrim(away_logo)='')
    ORDER BY match_date,id LIMIT 61`;
  if(fixtures.length>60)return json({ok:false,error:'fixture_bound'},409);
  phase='local_crest_evidence';
  const leagues=crestEvidenceLeagues(league),names=[...new Set(fixtures.flatMap(f=>[f.home_team,f.away_team].flatMap(historicalTeamNameVariants)))];
  if(names.length>12000)return json({ok:false,error:'alias_bound'},409);
  // Hyperdrive uses fetch_types:false; avoid driver-dependent array OIDs.
  // Bind JSON text as scalar parameters and expand the arrays in PostgreSQL.
  const leagueJson=JSON.stringify(leagues),nameJson=JSON.stringify(names);
  phase='local_match_history';
  const candidates=names.length?await sql`
   SELECT DISTINCT league,home_team AS team,NULL::text AS short_name,home_logo AS crest,NULL::text AS team_id,'history' AS origin
   FROM public.matches WHERE league=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND match_date>=now()-interval '2 years'
   AND home_logo IS NOT NULL AND lower(home_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb)))
   UNION
   SELECT DISTINCT league,away_team,NULL::text,away_logo,NULL::text,'history'
   FROM public.matches WHERE league=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND match_date>=now()-interval '2 years'
   AND away_logo IS NOT NULL AND lower(away_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb))) LIMIT 6001`:[];
  phase='local_standings_permissions';
  const [permissions]=await sql`SELECT has_table_privilege(current_user,'public.public_competition_standings','SELECT') AS standings`;
  if(permissions?.standings&&names.length){
   phase='local_standings_evidence';
   const rows=await sql`SELECT DISTINCT league_name AS league,team_name AS team,team_short_name AS short_name,team_crest AS crest,team_id::text AS team_id,'standings' AS origin
   FROM public.public_competition_standings WHERE league_name=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND team_crest IS NOT NULL
   AND (lower(team_name)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb))) OR lower(team_short_name)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb)))) LIMIT 6001`;
   candidates.push(...rows);
  }
  if(candidates.length>6000)return json({ok:false,error:'evidence_bound'},409);
  phase='runner_evidence';
  const raw=await request.text();
  if(raw.length>2000000)return json({ok:false,error:'evidence_size'},400);
  const payload=raw?JSON.parse(raw):{};
  const entries=payload.entries||[], verified=payload.verified||[];
  if(!Array.isArray(entries)||entries.length>60||!Array.isArray(verified)||verified.length>240)return json({ok:false,error:'evidence_shape'},400);
  const verifiedUrls=new Set(verified.map(u=>approvedCrestSource(u)||reviewedCupCrestUrl(u)).filter(Boolean));
  const external=new Map();
  for(const entry of entries){
   const id=String(entry?.id||'');
   if(!/^\d{1,24}$/.test(id)||external.has(id))return json({ok:false,error:'evidence_identity'},400);
   external.set(id,entry);
  }
  const proposals=[],remaining=[];
  let unresolved=0,localSlots=0,providerSlots=0,identityMismatch=0;
  for(const fixture of fixtures){
   let home=teamCrestUrl(fixture.home_logo)?null:recoverTeamCrest(fixture.home_team,league,candidates);
   let away=teamCrestUrl(fixture.away_logo)?null:recoverTeamCrest(fixture.away_team,league,candidates);
   localSlots+=Number(!!home)+Number(!!away);
   const needHome=!teamCrestUrl(fixture.home_logo)&&!home,needAway=!teamCrestUrl(fixture.away_logo)&&!away;
   if(needHome||needAway){
    const item=external.get(String(fixture.espn_id));
    const evidence=item&&withReviewedCupCrests(fixture,linkedCrestEvidence(fixture,item.event)||summaryCrestEvidence(fixture,item.summary));
    if(item&&!evidence)identityMismatch++;
    if(evidence){
     if(needHome){home=evidence.home.find(u=>verifiedUrls.has(u))||null;providerSlots+=Number(!!home);}
     if(needAway){away=evidence.away.find(u=>verifiedUrls.has(u))||null;providerSlots+=Number(!!away);}
    }
   }
   const missingHome=!teamCrestUrl(fixture.home_logo)&&!home,missingAway=!teamCrestUrl(fixture.away_logo)&&!away;
   unresolved+=Number(missingHome)+Number(missingAway);
   if(missingHome||missingAway)remaining.push({espn_id:fixture.espn_id,league,home_team:fixture.home_team,away_team:fixture.away_team,match_date:fixture.match_date,missingHome,missingAway});
   if(home||away)proposals.push({fixture,home,away});
  }
  phase='apply';
  let applied=0;
  if(!dryRun)await sql.begin(async tx=>{
   for(const {fixture:f,home,away} of proposals){
    const saved=await tx`UPDATE public.matches SET
     home_logo=CASE WHEN nullif(btrim(home_logo),'') IS NULL THEN coalesce(${home},home_logo) ELSE home_logo END,
     away_logo=CASE WHEN nullif(btrim(away_logo),'') IS NULL THEN coalesce(${away},away_logo) ELSE away_logo END
     WHERE id=${f.id}::uuid AND espn_id IS NOT DISTINCT FROM ${f.espn_id} AND league=${f.league}
     AND home_team=${f.home_team} AND away_team=${f.away_team} AND match_date=${f.match_date}::timestamptz
     AND ((nullif(btrim(home_logo),'') IS NULL AND ${home}::text IS NOT NULL) OR (nullif(btrim(away_logo),'') IS NULL AND ${away}::text IS NOT NULL))
     RETURNING id`;
    applied+=saved.length;
   }
  });
  return json({ok:true,league,dryRun,fixtures:fixtures.length,plannedRows:proposals.length,plannedSlots:proposals.reduce((n,p)=>n+Number(!!p.home)+Number(!!p.away),0),unresolved,identityMismatch,localSlots,providerSlots,remaining,applied,verifiedImages:verifiedUrls.size,standingsReadable:!!permissions?.standings});
 }catch(e){return json({ok:false,error:'crest_repair_failed',phase,kind:['TypeError','RangeError','SyntaxError','AbortError','TimeoutError','PostgresError','ConnectionError'].includes(e?.name)?e.name:'other',transport:/timeout|timed out/i.test(String(e?.message||''))?'timeout':/connection|socket|closed|reset|network/i.test(String(e?.message||''))?'connection':null,sqlState:/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null},409);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
