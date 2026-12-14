// Temporary owner-only bootstrap. No provider calls or public schema writes.
import postgres from 'postgres';
type Env={FACTSPORT_HYPERDRIVE:{connectionString:string};PROVISION_TOKEN:string;PRO_ANALYSIS_PASSWORD:string};
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(req:Request,env:Env){
 if(req.method!=='POST'||new URL(req.url).pathname!=='/provision'||!(/^[a-f0-9]{64}$/.test(env.PROVISION_TOKEN||''))||!(/^[a-f0-9]{64}$/.test(env.PRO_ANALYSIS_PASSWORD||'')))return response({ok:false},404);
 const given=req.headers.get('authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(given))return response({ok:false},404);
 const enc=new TextEncoder(),[a,b]=await Promise.all([env.PROVISION_TOKEN,given.slice(7)].map(s=>crypto.subtle.digest('SHA-256',enc.encode(s))));
 const x=new Uint8Array(a),y=new Uint8Array(b);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];if(diff)return response({ok:false},404);
 const sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
 try{return await sql.begin(async tx=>{
  const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='mketydbadmin' AS ok`;
  if(!identity?.ok)throw Error('identity');
  await tx`SELECT pg_advisory_xact_lock(279,1)`;
  const [exists]=await tx`SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='factsport_v2_pro_analysis_app') AS role_present, EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='factsport_pro_analysis') AS schema_present`;
  if(exists.role_present!==exists.schema_present)return response({ok:false,error:'partial_role_schema_requires_review'},409);
  if(exists.role_present){
   const [role]=await tx`SELECT rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname='factsport_v2_pro_analysis_app'`;
   const [members]=await tx`SELECT count(*)::int AS count FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname='factsport_v2_pro_analysis_app'`;
   if(!role?.rolcanlogin||role.rolsuper||role.rolinherit||role.rolcreaterole||role.rolcreatedb||role.rolreplication||role.rolbypassrls||members.count!==0)throw Error('role_drift');
   const [schema]=await tx`SELECT nspowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) AS owned FROM pg_namespace WHERE nspname='factsport_pro_analysis'`;
   if(!schema?.owned)throw Error('schema_owner');
   const [rows]=await tx`SELECT (SELECT count(*) FROM factsport_pro_analysis.analyses)::int AS analyses,(SELECT count(*) FROM factsport_pro_analysis.daily_selection)::int AS selections,(SELECT count(*) FROM factsport_pro_analysis.deliveries)::int AS deliveries`;
   if(rows.analyses!==0||rows.selections!==0||rows.deliveries!==0)return response({ok:false,error:'existing_pro_analysis_data_do_not_rotate'},409);
   // Recovery only for an unused role/schema. The workflow has separately
   // confirmed no deployed Worker or dedicated Hyperdrive exists.
   await tx.unsafe("ALTER ROLE factsport_v2_pro_analysis_app CONNECTION LIMIT 10 PASSWORD '"+env.PRO_ANALYSIS_PASSWORD+"'");
  }else{
  await tx.unsafe("CREATE ROLE factsport_v2_pro_analysis_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10 PASSWORD '"+env.PRO_ANALYSIS_PASSWORD+"'");
  await tx.unsafe(`CREATE SCHEMA factsport_pro_analysis;
  REVOKE ALL ON SCHEMA factsport_pro_analysis FROM PUBLIC;
  CREATE TABLE factsport_pro_analysis.analyses (
    match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE RESTRICT,
    analysis jsonb NOT NULL CHECK(jsonb_typeof(analysis)='object'),
    context jsonb NOT NULL DEFAULT '{}'::jsonb,
    generated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE factsport_pro_analysis.daily_selection (
    day date PRIMARY KEY, match_id uuid NOT NULL REFERENCES factsport_pro_analysis.analyses(match_id)
  );
  CREATE TABLE factsport_pro_analysis.deliveries (
    delivery_key text PRIMARY KEY,
    match_id uuid NOT NULL REFERENCES factsport_pro_analysis.analyses(match_id),
    audience text NOT NULL CHECK(audience IN ('public','private')),
    status text NOT NULL CHECK(status IN ('started','sent','rejected','unknown')),
    attempts integer NOT NULL DEFAULT 1 CHECK(attempts BETWEEN 1 AND 3),
    provider_message_id text, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
  );
  GRANT CONNECT ON DATABASE factsport_v2 TO factsport_v2_pro_analysis_app;
  GRANT USAGE ON SCHEMA public,factsport_pro_analysis TO factsport_v2_pro_analysis_app;
  GRANT SELECT (id,league,home_team,away_team,match_date,status,home_score,away_score,h2h,espn_id,api_id) ON public.matches TO factsport_v2_pro_analysis_app;
  GRANT SELECT ON public.public_competition_standings TO factsport_v2_pro_analysis_app;
  GRANT SELECT,INSERT ON factsport_pro_analysis.analyses,factsport_pro_analysis.daily_selection TO factsport_v2_pro_analysis_app;
  GRANT SELECT,INSERT,UPDATE ON factsport_pro_analysis.deliveries TO factsport_v2_pro_analysis_app;
  REVOKE ALL ON ALL TABLES IN SCHEMA factsport_pro_analysis FROM PUBLIC;`);
  }
  const [check]=await tx`SELECT
    has_column_privilege('factsport_v2_pro_analysis_app','public.matches','id','SELECT') AS match_read,
    has_column_privilege('factsport_v2_pro_analysis_app','public.matches','status','UPDATE') AS match_write,
    has_table_privilege('factsport_v2_pro_analysis_app','public.app_users','SELECT') AS user_read,
    has_table_privilege('factsport_v2_pro_analysis_app','public.media_social_channels','SELECT') AS media_read,
    has_table_privilege('factsport_v2_reader','factsport_pro_analysis.analyses','SELECT') AS public_analysis_read,
    (has_table_privilege('factsport_v2_pro_analysis_app','factsport_pro_analysis.analyses','SELECT') AND has_table_privilege('factsport_v2_pro_analysis_app','factsport_pro_analysis.analyses','INSERT')) AS analysis_write,
    has_schema_privilege('factsport_v2_pro_analysis_app','public','CREATE') AS public_create`;
  if(!check.match_read||!check.analysis_write||check.match_write||check.user_read||check.media_read||check.public_analysis_read||check.public_create)throw Error('privilege_boundary');
  return response({ok:true,privateSchema:true,resumedUnusedSchema:exists.role_present,leastPrivilege:true,publicMatchWrites:false,providerMessagesSent:0});
 });}catch{return response({ok:false,error:'provision_unconfirmed'},503);}finally{await sql.end().catch(()=>{});}
}};
