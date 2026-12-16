import postgres from 'postgres';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
import {linkedCrestEvidence,verifiedCrest,summaryCrestEvidence,readCrestProvider} from '../lib/ingestion/factsport-espn-crest-repair.mjs';
import {teamCrestUrl} from '../lib/media/team-crest-source.mjs';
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
 if(!Object.hasOwn(FACTSPORT_ESPN_SOCCER_COMPETITIONS,league))return json({ok:false,error:'league'},400);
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
  phase='fixture_read';
  const fixtures=await sql`SELECT id::text,espn_id,league,home_team,away_team,match_date,status,home_logo,away_logo FROM public.matches
    WHERE league=${league} AND espn_id IS NOT NULL AND match_date>=now()-interval '2 days' AND match_date<now()+interval '7 days'
    AND (home_logo IS NULL OR btrim(home_logo)='' OR away_logo IS NULL OR btrim(away_logo)='')
    ORDER BY match_date,id LIMIT 61`;
  if(fixtures.length>60)return json({ok:false,error:'fixture_bound'},409);
  phase='fixture_grouping';
  const groups=new Map(),proposals=[],cache=new Map(),providerErrors={};
  const record=key=>{providerErrors[key]=(providerErrors[key]||0)+1;};
  let unresolved=0,identityMismatch=0,summaryFallbacks=0;
  for(const row of fixtures){
   const date=new Date(row.match_date);
   if(!Number.isFinite(date.getTime())){record('invalid_kickoff');unresolved+=Number(!teamCrestUrl(row.home_logo))+Number(!teamCrestUrl(row.away_logo));continue;}
   const day=date.toISOString().slice(0,10).replaceAll('-','');
   const bucket=groups.get(day)||[];bucket.push(row);groups.set(day,bucket);
  }
  phase='provider_evidence';
  for(const [day,bucket] of groups){
   const source=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/'+FACTSPORT_ESPN_SOCCER_COMPETITIONS[league]+'/scoreboard');
   source.searchParams.set('dates',day);source.searchParams.set('limit','100');
   const result=await readCrestProvider(source);
   const events=Array.isArray(result.data?.events)&&result.data.events.length<100?result.data.events:[];
   if(result.error)record('scoreboard_'+result.error);
   else if(!events.length)record('scoreboard_empty_or_truncated');
   for(const fixture of bucket){
    const matches=events.filter(x=>String(x.id)===String(fixture.espn_id));
    let evidence=matches.length===1?linkedCrestEvidence(fixture,matches[0]):null;
    let home=teamCrestUrl(fixture.home_logo)?null:await verifiedCrest(evidence?.home||[],cache);
    let away=teamCrestUrl(fixture.away_logo)?null:await verifiedCrest(evidence?.away||[],cache);
    if((!teamCrestUrl(fixture.home_logo)&&!home)||(!teamCrestUrl(fixture.away_logo)&&!away)){
     if(/^\d{1,24}$/.test(String(fixture.espn_id))&&summaryFallbacks<30){
      summaryFallbacks++;
      const summary=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
      summary.searchParams.set('event',String(fixture.espn_id));
      const extra=await readCrestProvider(summary);
      if(extra.error)record('summary_'+extra.error);
      const fallback=summaryCrestEvidence(fixture,extra.data);
      if(fallback){
       evidence=fallback;
       if(!teamCrestUrl(fixture.home_logo)&&!home)home=await verifiedCrest(fallback.home,cache);
       if(!teamCrestUrl(fixture.away_logo)&&!away)away=await verifiedCrest(fallback.away,cache);
      }
     }
    }
    if(!evidence)identityMismatch++;
    unresolved+=Number(!teamCrestUrl(fixture.home_logo)&&!home)+Number(!teamCrestUrl(fixture.away_logo)&&!away);
    if(home||away)proposals.push({fixture,home,away});
   }
  }
  phase='apply';
  let applied=0;
  if(!dryRun)await sql.begin(async tx=>{
   for(const {fixture:f,home,away} of proposals){
    const saved=await tx`UPDATE public.matches SET
     home_logo=CASE WHEN nullif(btrim(home_logo),'') IS NULL THEN coalesce(${home},home_logo) ELSE home_logo END,
     away_logo=CASE WHEN nullif(btrim(away_logo),'') IS NULL THEN coalesce(${away},away_logo) ELSE away_logo END
     WHERE id=${f.id}::uuid AND espn_id=${f.espn_id} AND league=${f.league}
     AND home_team=${f.home_team} AND away_team=${f.away_team} AND match_date=${f.match_date}::timestamptz
     AND ((nullif(btrim(home_logo),'') IS NULL AND ${home}::text IS NOT NULL) OR (nullif(btrim(away_logo),'') IS NULL AND ${away}::text IS NOT NULL))
     RETURNING id`;
    applied+=saved.length;
   }
  });
  return json({ok:true,league,dryRun,fixtures:fixtures.length,plannedRows:proposals.length,plannedSlots:proposals.reduce((n,p)=>n+Number(!!p.home)+Number(!!p.away),0),unresolved,identityMismatch,summaryFallbacks,providerErrors,applied,verifiedImages:[...cache.values()].filter(Boolean).length});
 }catch(e){return json({ok:false,error:'crest_repair_failed',phase,kind:['TypeError','RangeError','SyntaxError','AbortError','TimeoutError'].includes(e?.name)?e.name:'other',sqlState:/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:null},409);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
