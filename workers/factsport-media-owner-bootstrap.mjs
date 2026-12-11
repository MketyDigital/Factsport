import postgres from 'postgres';

async function authorized(request, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const supplied = request.headers.get('Authorization') || '';
  if (!/^Bearer [a-f0-9]{64}$/.test(supplied)) return false;
  const encoder = new TextEncoder();
  const [a,b] = await Promise.all([token,supplied.slice(7)].map(value => crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const left=new Uint8Array(a), right=new Uint8Array(b);
  let mismatch=0; for(let i=0;i<left.length;i++) mismatch|=left[i]^right[i];
  return mismatch===0;
}
const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export default {
  async fetch(request,env) {
    if(request.method!=='POST' || new URL(request.url).pathname!=='/__internal/media-owner-bootstrap' ||
       !await authorized(request,env.FACTSPORT_OWNER_BOOTSTRAP_TOKEN)) return new Response('Not found',{status:404});
    let identity;
    try {
      const raw=await request.text();
      if(raw.length>4096) return json({ok:false,error:'invalid_identity'},400);
      identity=JSON.parse(raw);
      if(typeof identity.issuer!=='string'||!identity.issuer.startsWith('https://')||identity.issuer.length>1000||
         typeof identity.subject!=='string'||identity.subject.length<1||identity.subject.length>512||
         (identity.email!==null&&(typeof identity.email!=='string'||identity.email.length>320))||
         typeof identity.emailVerified!=='boolean'||identity.invite||!Number.isInteger(identity.issuedAt)||
         identity.issuedAt < Math.floor(Date.now()/1000)-1805||identity.issuedAt > Math.floor(Date.now()/1000)+5) return json({ok:false,error:'invalid_or_expired_identity'},400);
    } catch { return json({ok:false,error:'invalid_identity'},400); }
    let sql;
    try {
      sql=postgres(env.FACTSPORT_HYPERDRIVE.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
      const result=await sql.begin(async tx=>{
        const [db]=await tx`SELECT current_database() AS database,current_user AS role`;
        if(db.database!=='factsport_v2'||db.role!=='mketydbadmin') return {ok:false,error:'unexpected_database_identity'};
        await tx`SELECT pg_advisory_xact_lock(hashtext('factsport-media-access'))`;
        const existing=await tx`SELECT user_id FROM public.external_identities WHERE issuer=${identity.issuer} AND subject=${identity.subject}`;
        const target=existing[0]?.user_id;
        if(target) {
          const active=await tx`SELECT 1 FROM public.media_editorial_memberships WHERE user_id=${target}::uuid AND role_key='media_admin' AND revoked_at IS NULL`;
          if(active.length) return {ok:true,status:'already_active'};
        }
        // A bootstrap cannot bypass an existing or previously revoked administrator.
        const [history]=await tx`SELECT count(*)::int AS count FROM public.media_editorial_memberships WHERE role_key='media_admin'`;
        if(history.count!==0) return {ok:false,error:'media_admin_history_exists_use_existing_admin_or_reviewed_recovery'};
        const [profile]=await tx`SELECT to_regclass('public.media_staff_access_profiles') IS NOT NULL AS ready`;
        if(!profile.ready) return {ok:false,error:'media_access_migration_required'};
        let userId=target;
        if(!userId){
          const [user]=await tx`INSERT INTO public.app_users DEFAULT VALUES RETURNING id`;
          userId=user.id;
          await tx`INSERT INTO public.external_identities (issuer,subject,user_id) VALUES (${identity.issuer},${identity.subject},${userId}::uuid)`;
        }
        await tx`INSERT INTO public.media_staff_access_profiles (user_id,email_hint,email_verified) VALUES (${userId}::uuid,${identity.email},${identity.emailVerified}) ON CONFLICT (user_id) DO UPDATE SET email_hint=EXCLUDED.email_hint,email_verified=EXCLUDED.email_verified,updated_at=now()`;
        // Self-reference satisfies the historical non-null granted_by FK; audit
        // explicitly identifies the trusted out-of-band operator bootstrap.
        await tx`INSERT INTO public.media_editorial_memberships (user_id,role_key,granted_by,grant_reason) VALUES (${userId}::uuid,'media_admin',${userId}::uuid,'First owner approved by repository operator using verified Entra enrollment')`;
        await tx`INSERT INTO public.media_editorial_audit_events (actor_user_id,action,target_user_id,details) VALUES (NULL,'membership_granted',${userId}::uuid,'{"role":"media_admin","method":"repository_operator_first_owner_bootstrap"}'::jsonb)`;
        return {ok:true,status:'created'};
      });
      return json(result,result.ok?200:409);
    } catch(error) {
      return json({ok:false,error:'owner_bootstrap_failed',sqlState:/^[A-Z0-9]{5}$/.test(error?.code||'')?error.code:null},503);
    } finally { if(sql) await sql.end().catch(()=>{}); }
  },
};
