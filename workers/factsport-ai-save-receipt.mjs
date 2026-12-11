import postgres from 'postgres';
export default {
  async fetch(request,env){
    if(request.method!=='GET'||new URL(request.url).pathname!=='/__internal/ai-save-receipt'||!env.FACTSPORT_PREVIEW_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.FACTSPORT_PREVIEW_TOKEN)return new Response('Not found',{status:404});
    let sql;
    try{
      sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
      const result=await sql.begin('read only',async tx=>{
        const [identity]=await tx`SELECT current_database() AS database,current_user AS role,current_setting('transaction_read_only') AS read_only,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS writer_member`;
        if(identity.database!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||identity.read_only!=='on'||!identity.writer_member)throw new Error('wrong_database_identity');
        const rows=await tx`SELECT provider_id,is_active,updated_at,
          (length(api_key_ciphertext)>=32 AND length(api_key_iv)=16 AND key_version=1) AS encrypted_credential_present
          FROM public.media_ai_provider_credentials ORDER BY is_active DESC,updated_at DESC`;
        const [audit]=await tx`SELECT count(*)::int AS saved_events,max(created_at) AS last_save_event FROM public.media_editorial_audit_events WHERE action='ai_provider_configured'`;
        const checks=await tx`SELECT conname AS name,pg_get_constraintdef(oid) AS definition,
          convalidated AS validated,conkey::text AS columns
          FROM pg_catalog.pg_constraint
          WHERE conrelid='public.media_editorial_audit_events'::regclass AND contype='c'
          ORDER BY conname`;
        return {providers:rows,audit,checks,observed_at:new Date().toISOString()};
      });
      return Response.json({ok:true,readOnly:true,writesPerformed:0,...result},{headers:{'Cache-Control':'no-store'}});
    }catch(e){return Response.json({ok:false,error:'receipt_failed',sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null},{status:503});}
    finally{if(sql)await sql.end().catch(()=>{});}
  }
};
