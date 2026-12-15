import postgres from 'postgres';
export default {async fetch(request,env){
 const headers={'Cache-Control':'no-store'};
 if(request.method!=='POST'||new URL(request.url).pathname!=='/provision')return new Response(null,{status:404,headers});
 const auth=request.headers.get('authorization')||'', token=String(env.PROVISION_TOKEN||'');
 if(!/^[a-f0-9]{64}$/.test(token)||auth.length!==71)return new Response(null,{status:404,headers});
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([token,auth.slice(7)].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(a)[i]^new Uint8Array(b)[i];
 if(diff||!auth.startsWith('Bearer '))return new Response(null,{status:404,headers});
 const password=String(env.LOGIN_PASSWORD||'');
 if(!/^[a-f0-9]{64}$/.test(password)||!env.ADMIN?.connectionString)return Response.json({ok:false},{status:503,headers});
 const sql=postgres(env.ADMIN.connectionString,{max:1,prepare:false,fetch_types:false,connect_timeout:10,idle_timeout:5});
 try{
  await sql.begin(async tx=>{
   const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='mketydbadmin' AS ok`;
   if(!identity?.ok)throw Error('identity');
   const [cap]=await tx`SELECT NOT (rolsuper OR rolcanlogin OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls) AS ok FROM pg_roles WHERE rolname='factsport_v2_community_api'`;
   if(!cap?.ok)throw Error('capability');
   const [existing]=await tx`SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='factsport_v2_community_app') AS present`;
   if(existing.present)throw Error('existing_login_no_rotation');
   await tx.unsafe("CREATE ROLE factsport_v2_community_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5 PASSWORD '"+password+"'");
   await tx`GRANT factsport_v2_community_api TO factsport_v2_community_app`;
   const [check]=await tx`SELECT pg_has_role('factsport_v2_community_app','factsport_v2_community_api','USAGE')
    AND has_function_privilege('factsport_v2_community_app','public.submit_anonymous_media_chat(text,text,uuid,text,uuid)','EXECUTE')
    AND NOT has_table_privilege('factsport_v2_community_app','public.media_match_chat_messages','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('factsport_v2_community_app','public.media_visitor_participants','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('factsport_v2_community_app','public.predictions','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('factsport_v2_community_app','public.editorial_articles','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_schema_privilege('factsport_v2_community_app','public','CREATE') AS ok`;
   if(!check?.ok)throw Error('privileges');
  });
  return Response.json({ok:true,leastPrivilege:true},{headers});
 }catch{return Response.json({ok:false,error:'role_provision_refused_or_failed'},{status:409,headers});}
 finally{await sql.end().catch(()=>{});}
}};
