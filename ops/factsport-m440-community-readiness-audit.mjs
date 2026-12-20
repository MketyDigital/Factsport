import postgres from 'postgres';
import exact from './community-readiness-query.json';
const headers={'Cache-Control':'no-store'};
const respond=(body,status=200)=>Response.json(body,{status,headers});
const requiredFunctions=[
 ['emailSubmit','public.submit_media_chat_with_email(text,text,uuid,text,uuid,text,boolean)',true],
 ['sessionRead','public.get_media_chat_session(text)',true],
 ['sessionSubmit','public.submit_media_chat_session(text,text,uuid,text,uuid)',true],
 ['legacySubmitDenied','public.submit_anonymous_media_chat(text,text,uuid,text,uuid)',false],
 ['moderationDenied','public.moderate_media_chat_message(uuid,uuid,text,text)',false]
];
const deniedTables=[
 'media_chat_message_contacts','media_chat_email_blocks','media_chat_moderation_events',
 'media_chat_email_contacts','media_chat_email_consent_events','media_match_chat_messages',
 'media_visitor_participants','predictions','editorial_articles'
];
function failure(error){
 const code=String(error?.code||'');
 return {sqlState:/^[0-9A-Z]{5}$/.test(code)?code:null,transport:['CONNECT_TIMEOUT','CONNECTION_CLOSED','CONNECTION_DESTROYED','ECONNRESET','ETIMEDOUT','ECONNREFUSED'].includes(code)?code:null};
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname,token=String(env.AUDIT_TOKEN||''),auth=request.headers.get('authorization')||'';
 if(request.method!=='POST'||!['/probe','/audit'].includes(path)||!/^[a-f0-9]{64}$/.test(token)||auth.length!==71||!auth.startsWith('Bearer '))return new Response(null,{status:404,headers});
 const enc=new TextEncoder(),[a,b]=await Promise.all([token,auth.slice(7)].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(a)[i]^new Uint8Array(b)[i];
 if(diff)return new Response(null,{status:404,headers});
 if(path==='/probe')return respond({ok:true,readinessOnly:true,databaseConnected:false});
 if(!env.COMMUNITY?.connectionString)return respond({ok:false,phase:'binding'},503);
 const sql=postgres(env.COMMUNITY.connectionString,{max:1,fetch_types:false,prepare:true,connect_timeout:10,idle_timeout:5});
 let phase='connect',exactResult=null,exactError=null;
 try{
  const [identity]=await sql.unsafe("SELECT current_database()='factsport_v2' AS database_ok,current_user='factsport_v2_community_app' AS login_ok");
  if(!identity?.database_ok||!identity?.login_ok)return respond({ok:false,phase:'identity',databaseMatches:identity?.database_ok===true,loginMatches:identity?.login_ok===true},409);
  phase='exact';
  try{const [r]=await sql.unsafe(exact.query);exactResult=r?.ok===true;}catch(error){exactError=failure(error);}
  phase='checks';
  const checks=await sql.begin('read only',async tx=>{
   const [role]=await tx.unsafe("SELECT pg_has_role(current_user,'factsport_v2_community_api','USAGE') AS membership, NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)) AS restricted");
   const result={membership:role?.membership===true,restricted:role?.restricted===true};
   for(const [key,signature,expected] of requiredFunctions){
    const [r]=await tx.unsafe("SELECT to_regprocedure($1) IS NOT NULL AS present,has_function_privilege(current_user,to_regprocedure($1),'EXECUTE') AS allowed",[signature]);
    result[key]={present:r?.present===true,allowed:r?.allowed===true,passed:r?.present===true&&r.allowed===expected};
   }
   for(const table of deniedTables){
    const [r]=await tx.unsafe("SELECT to_regclass($1) IS NOT NULL AS present,has_table_privilege(current_user,to_regclass($1),'SELECT,INSERT,UPDATE,DELETE') AS allowed",['public.'+table]);
    result[table]={present:r?.present===true,allowed:r?.allowed===true,passed:r?.present===true&&r.allowed===false};
   }
   return result;
  });
  return respond({ok:true,readOnly:true,exactResult,exactError,checks});
 }catch(error){return respond({ok:false,phase,exactResult,exactError,...failure(error)},503);}
 finally{await sql.end({timeout:1}).catch(()=>{});}
}};
