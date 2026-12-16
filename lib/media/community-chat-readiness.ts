import 'server-only';
import {env} from 'cloudflare:workers';
import {withFactsportCommunityPostgres} from '@/lib/adapters/postgres-client';

export function mediaChatConfigured(){
 return env.FACTSPORT_MEDIA_COMMUNITY_BACKEND==='postgres'&&
  Boolean(env.FACTSPORT_COMMUNITY_HYPERDRIVE?.connectionString)&&
  typeof env.FACTSPORT_MEDIA_VISITOR_SECRET==='string'&&env.FACTSPORT_MEDIA_VISITOR_SECRET.length>=48&&
  typeof env.FACTSPORT_MEDIA_NETWORK_PEPPER==='string'&&env.FACTSPORT_MEDIA_NETWORK_PEPPER.length>=48&&
  typeof env.FACTSPORT_MEDIA_TURNSTILE_SECRET==='string'&&env.FACTSPORT_MEDIA_TURNSTILE_SECRET.length>=20&&
  typeof env.FACTSPORT_MEDIA_TURNSTILE_SITE_KEY==='string'&&env.FACTSPORT_MEDIA_TURNSTILE_SITE_KEY.length>=10;
}
export function mediaChatWritesEnabled(){
 return mediaChatConfigured()&&(env.FACTSPORT_MEDIA_CHAT_WRITES==='enabled'||env.FACTSPORT_MEDIA_COMMUNITY_WRITES==='enabled');
}
// The probe never inserts chat, creates visitors or contacts Turnstile.
export async function verifyMediaChatDatabase(){
 if(!env.FACTSPORT_COMMUNITY_HYPERDRIVE?.connectionString)return false;
 try{
  return await withFactsportCommunityPostgres(async sql=>{
   const [r]=await sql`SELECT current_database()='factsport_v2'
      AND current_user='factsport_v2_community_app'
      AND pg_has_role(current_user,'factsport_v2_community_api','USAGE')
      AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
      AND has_function_privilege(current_user,'public.submit_media_chat_with_email(text,text,uuid,text,uuid,text,boolean)','EXECUTE')
      AND has_function_privilege(current_user,'public.get_media_chat_session(text)','EXECUTE')
      AND has_function_privilege(current_user,'public.submit_media_chat_session(text,text,uuid,text,uuid)','EXECUTE')
      AND NOT has_function_privilege(current_user,'public.submit_anonymous_media_chat(text,text,uuid,text,uuid)','EXECUTE')
      AND to_regclass('public.media_chat_message_contacts') IS NOT NULL
      AND NOT has_table_privilege(current_user,'public.media_chat_message_contacts','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.media_chat_email_blocks','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.media_chat_moderation_events','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_function_privilege(current_user,'public.moderate_media_chat_message(uuid,uuid,text,text)','EXECUTE')
      AND NOT has_table_privilege(current_user,'public.media_chat_email_contacts','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.media_chat_email_consent_events','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.media_match_chat_messages','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.media_visitor_participants','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.predictions','SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege(current_user,'public.editorial_articles','SELECT,INSERT,UPDATE,DELETE')
      AS ok`;
   return r?.ok===true;
  });
 }catch{return false;}
}
