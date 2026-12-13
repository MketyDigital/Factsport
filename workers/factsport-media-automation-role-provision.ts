import postgres from 'postgres';

interface Env {
  FACTSPORT_HYPERDRIVE:{connectionString:string};
  FACTSPORT_PROVISION_TOKEN?:string;
  FACTSPORT_MEDIA_AUTOMATION_PASSWORD?:string;
}
async function tokenMatches(expected:string,provided:string){
  if(expected.length<32||expected.length>4096||!provided||provided.length>4096)return false;
  const enc=new TextEncoder();
  const [a,b]=await Promise.all([expected,provided].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
  const x=new Uint8Array(a),y=new Uint8Array(b);let difference=0;
  for(let i=0;i<x.length;i++)difference|=x[i]^y[i];
  return difference===0;
}
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export default {
 async fetch(request:Request,env:Env){
  const header=request.headers.get('authorization')||'';
  if(request.method!=='POST'||new URL(request.url).pathname!=='/__internal/provision-media-automation'||!(await tokenMatches(env.FACTSPORT_PROVISION_TOKEN||'',header.startsWith('Bearer ')?header.slice(7):'')))return respond({error:'not_found'},404);
  const password=env.FACTSPORT_MEDIA_AUTOMATION_PASSWORD||'';
  if(!/^[a-f0-9]{64}$/.test(password)||!env.FACTSPORT_HYPERDRIVE?.connectionString)return respond({error:'invalid_provision_configuration'},503);
  const sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,fetch_types:false,prepare:false,connect_timeout:10,idle_timeout:5});
  try{
   const result=await sql.begin(async tx=>{
    const [identity]=await tx`SELECT current_database() AS database,current_user AS connected_as`;
    if(identity?.database!=='factsport_v2'||identity.connected_as!=='mketydbadmin')throw Error('unexpected_database_identity');
    await tx`SELECT pg_advisory_xact_lock(233,1)`;
    const [ledger]=await tx`SELECT count(*)::int AS count FROM public.factsport_schema_migrations WHERE version IN (64,65)`;
    if(ledger?.count!==2)throw Error('migration_0064_0065_required');
    const [cap]=await tx`SELECT rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname='factsport_v2_media_automation_writer'`;
    if(!cap||cap.rolcanlogin||cap.rolsuper||cap.rolinherit||cap.rolcreaterole||cap.rolcreatedb||cap.rolreplication||cap.rolbypassrls)throw Error('automation_capability_role_drift');
    const [existing]=await tx`SELECT 1 AS present FROM pg_roles WHERE rolname='factsport_v2_media_automation_writer_app'`;
    if(existing)throw Error('existing_login_no_rotation');
    // Fixed SQL role name and validated random 64-character hex password only.
    await tx.unsafe(`CREATE ROLE factsport_v2_media_automation_writer_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5 PASSWORD '${password}'`);
    await tx`GRANT factsport_v2_media_automation_writer TO factsport_v2_media_automation_writer_app`;
    const [r]=await tx`SELECT
      pg_has_role('factsport_v2_media_automation_writer_app','factsport_v2_media_automation_writer','USAGE') AS inherits_capability,
      has_schema_privilege('factsport_v2_media_automation_writer_app','public','USAGE') AS schema_usage,
      has_schema_privilege('factsport_v2_media_automation_writer_app','public','CREATE') AS schema_create,
      has_database_privilege('factsport_v2_media_automation_writer_app',current_database(),'TEMP') AS database_temp,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_transitions','SELECT') AS can_read_transitions,
      has_column_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_transitions','status','UPDATE') AS can_process_transitions,
      has_column_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_transitions','new_snapshot','UPDATE') AS can_rewrite_snapshots,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_events','INSERT') AS can_insert_events,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_deliveries','INSERT') AS can_insert_deliveries,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_deliveries','UPDATE') AS can_dispatch_deliveries,
      has_column_privilege('factsport_v2_media_automation_writer_app','public.media_social_match_delivery_attempts','provider_started_at','UPDATE') AS can_start_provider,
      has_column_privilege('factsport_v2_media_automation_writer_app','public.media_social_capture_control','capture_enabled','UPDATE') AS can_enable_capture,
      has_column_privilege('factsport_v2_media_automation_writer_app','public.media_social_capture_control','dispatch_enabled','UPDATE') AS can_enable_dispatch,
      has_any_column_privilege('factsport_v2_media_automation_writer_app','public.matches','UPDATE') AS can_change_matches,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.predictions','SELECT,INSERT,UPDATE,DELETE') AS can_access_predictions,
      has_table_privilege('factsport_v2_media_automation_writer_app','public.editorial_articles','SELECT,INSERT,UPDATE,DELETE') AS can_access_editorial_articles`;
    if(!r||!['inherits_capability','schema_usage','can_read_transitions','can_process_transitions','can_insert_events','can_insert_deliveries'].every(k=>r[k]===true)||
     !['schema_create','database_temp','can_rewrite_snapshots','can_dispatch_deliveries','can_start_provider','can_enable_capture','can_enable_dispatch','can_change_matches','can_access_predictions','can_access_editorial_articles'].every(k=>r[k]===false))throw Error('automation_login_privilege_check_failed');
    return {ok:true,database:'factsport_v2',loginRole:'factsport_v2_media_automation_writer_app',capabilityRole:'factsport_v2_media_automation_writer',leastPrivilege:true,connectionLimit:5,canStartProvider:false,canEnableDispatch:false,canChangeMatches:false,canAccessPredictions:false};
   });
   return respond(result);
  }catch(error){
   const message=error instanceof Error?error.message:'';
   const reason=['unexpected_database_identity','migration_0064_0065_required','automation_capability_role_drift','existing_login_no_rotation','automation_login_privilege_check_failed'].includes(message)?message:'automation_provision_failed';
   return respond({ok:false,error:reason},409);
  }finally{try{await sql.end()}catch{}}
 }
};
