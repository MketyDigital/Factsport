import postgres from 'postgres';
import {encryptCredential,decryptCredential} from '../lib/media/ai-credential-crypto-core.mjs';
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const ROLLBACK=Symbol('mandatory_rollback');
export default {
  async fetch(request,env){
    if(request.method!=='POST'||new URL(request.url).pathname!=='/__internal/ai-save-diagnose'||!env.FACTSPORT_PREVIEW_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.FACTSPORT_PREVIEW_TOKEN)return new Response('Not found',{status:404});
    let sql,stage='identity',verified=false,legacyAuditJsonType=null;
    try{
      sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:true,fetch_types:false,connect_timeout:10,idle_timeout:5});
      const [identity]=await sql`SELECT current_database() AS database,current_user AS role,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS writer_member`;
      if(identity.database!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||!identity.writer_member)return response({ok:false,stage,error:'wrong_identity'},409);
      stage='encrypt';
      if(!env.FACTSPORT_AI_CREDENTIALS_MASTER_KEY)return response({ok:false,stage,error:'master_key_missing'},409);
      const synthetic='factsport-ci-rollback-'+crypto.randomUUID();
      const encrypted=await encryptCredential(synthetic,env.FACTSPORT_AI_CREDENTIALS_MASTER_KEY);
      if(await decryptCredential(encrypted.ciphertext,encrypted.iv,encrypted.keyVersion,env.FACTSPORT_AI_CREDENTIALS_MASTER_KEY)!==synthetic)throw Error('crypto_roundtrip_failed');
      const marker=crypto.randomUUID();
      try{
        await sql.begin(async tx=>{
          stage='guard';
          await tx`SET LOCAL lock_timeout = '2s'`;
          await tx`SET LOCAL statement_timeout = '8s'`;
          // Never touch a real provider row: skip if any credential exists.
          // A short table lock prevents racing a real first save.
          await tx`LOCK TABLE public.media_ai_provider_credentials IN SHARE ROW EXCLUSIVE MODE`;
          const [existing]=await tx`SELECT count(*)::int AS count FROM public.media_ai_provider_credentials`;
          if(existing.count!==0){stage='existing_credential_present';throw ROLLBACK;}
          const [actor]=await tx`SELECT user_id FROM public.media_editorial_memberships WHERE role_key='media_admin' AND revoked_at IS NULL LIMIT 1`;
          if(!actor){stage='no_active_admin';throw ROLLBACK;}
          stage='select_existing';
          await tx`SELECT key_last4,api_key_ciphertext,api_key_iv,key_version FROM public.media_ai_provider_credentials WHERE provider_id='mkety-assist' FOR UPDATE`;
          stage='deactivate';
          await tx`UPDATE public.media_ai_provider_credentials SET is_active=false,updated_at=now() WHERE is_active=true`;
          stage='upsert';
          const rows=await tx`INSERT INTO public.media_ai_provider_credentials(provider_id,api_base_url,model_alias,project_id,api_key_ciphertext,api_key_iv,key_version,key_last4,is_active,configured_by,updated_by)
          VALUES ('mkety-assist','https://ci.assist.mkety.app','ci-rollback',NULL,${encrypted.ciphertext},${encrypted.iv},${encrypted.keyVersion},'TEST',true,${actor.user_id}::uuid,${actor.user_id}::uuid)
          ON CONFLICT(provider_id) DO UPDATE SET api_base_url=EXCLUDED.api_base_url,model_alias=EXCLUDED.model_alias,project_id=EXCLUDED.project_id,api_key_ciphertext=EXCLUDED.api_key_ciphertext,api_key_iv=EXCLUDED.api_key_iv,key_version=EXCLUDED.key_version,key_last4=EXCLUDED.key_last4,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now()
          RETURNING provider_id,api_base_url,model_alias,project_id,key_last4,is_active,updated_at::text`;
          if(rows.length!==1)throw Error('upsert_receipt_missing');
          stage='audit_json_type';
          const [shape]=await tx`SELECT jsonb_typeof(${JSON.stringify({diagnosticMarker:marker,providerId:'mkety-assist'})}::jsonb) AS legacy_type`;
          legacyAuditJsonType=shape.legacy_type;
          stage='audit_insert';
          await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,details) VALUES(${actor.user_id}::uuid,'ai_provider_configured',jsonb_build_object('diagnosticMarker',${marker}::text,'providerId','mkety-assist'))`;
          stage='read_back';
          const [read]=await tx`SELECT key_last4,updated_at::text FROM public.media_ai_provider_credentials WHERE provider_id='mkety-assist' AND is_active=true`;
          if(read?.updated_at!==rows[0].updated_at||read?.key_last4!==rows[0].key_last4)throw Error('readback_mismatch');
          stage='rollback';
          // No success path commits, even if every SQL operation passes.
          throw ROLLBACK;
        });
        throw Error('unexpected_transaction_commit');
      }catch(e){if(e!==ROLLBACK)throw e;}
      const [after]=await sql`SELECT (SELECT count(*)::int FROM public.media_ai_provider_credentials WHERE model_alias='ci-rollback' AND key_last4='TEST') AS test_rows,(SELECT count(*)::int FROM public.media_editorial_audit_events WHERE details->>'diagnosticMarker'=${marker}) AS test_audits`;
      verified=after.test_rows===0&&after.test_audits===0;
      return response({ok:verified,stage,rolledBack:verified,legacyAuditJsonType,testRowsRemaining:after.test_rows,testAuditEventsRemaining:after.test_audits},verified?200:503);
    }catch(e){return response({ok:false,stage,legacyAuditJsonType,sqlState:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:null,constraint:['media_ai_one_active_provider_idx','media_editorial_audit_events_action_check','media_editorial_audit_events_details_check','media_ai_provider_credentials_api_base_url_check','media_ai_provider_credentials_model_alias_check','media_ai_provider_credentials_api_key_ciphertext_check','media_ai_provider_credentials_api_key_iv_check','media_ai_provider_credentials_key_last4_check'].includes(e?.constraint_name)?e.constraint_name:null},503);}
    finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
  }
};
