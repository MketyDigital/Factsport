// Owner-authorized insert-only restoration. Never log template text or credentials.
import postgres from 'postgres';
const routes={buf_x1:{goals:'buf_x1',lineups:'make1',kickoff:'buf_x1',fulltime:'make1',halftime:'make1',var_overturn:'make1'},buf_x2:{goals:'buf_x2',kickoff:'buf_x2',fulltime:'buf_x2'},fb1:{goals:'fb1',lineups:'fb1',kickoff:'fb1',fulltime:'fb1',halftime:'fb1',var_overturn:'fb1',penalty_awarded:'fb1'}};
const allowed=new Set(['HOME','AWAY','H_SCORE','A_SCORE','LINK','TIME','SCORER','STATUS','HASHTAGS','STAKES','ROUND','GROUP','CTA','PRE_CTA']);
const valid=v=>typeof v==='string'&&v.trim().length>0&&v.length<=10000&&!/https?:\/\/|<[^>]*>|\b(?:bet now|place (?:a |your )?bet|bonus code|free bet|bookmaker|wager|pro slip)\b/i.test(v)&&[...v.matchAll(/\[([A-Z_]+)\]/g)].every(m=>allowed.has(m[1]));
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(req,env){
 if(req.method!=='POST'||new URL(req.url).pathname!=='/restore'||!env.PROBE_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.PROBE_TOKEN)return json({ok:false},404);
 let sql;
 try{
  const raw=await req.text();if(raw.length>170000)throw Error('invalid');
  const input=JSON.parse(raw);
  const plan=Object.entries(routes).flatMap(([channel,events])=>Object.entries(events).map(([event,source])=>({channel,event,source,text:input?.[event]?.[source]})));
  if(plan.length!==16||plan.some(p=>!valid(p.text)))throw Error('invalid');
  sql=postgres(env.EDITORIAL.connectionString,{max:1,fetch_types:false,connect_timeout:15,idle_timeout:5});
  const receipt=await sql.begin(async tx=>{
   await tx`SET LOCAL statement_timeout='20s'`;
   const [identity]=await tx`SELECT current_database() AS db,current_user AS role,pg_has_role(current_user,'factsport_v2_editorial_writer','USAGE') AS permitted`;
   if(identity.db!=='factsport_v2'||identity.role!=='factsport_v2_editorial_app'||!identity.permitted)throw Error('identity');
   const result={ok:true,planned:16,inserted:0,preserved:0,skipped:0,rows:[]};
   for(const p of plan){
    const rows=await tx`SELECT c.id::text AS id,r.is_enabled AS enabled,c.is_enabled AS channel_enabled FROM public.media_social_channels c JOIN public.media_social_event_routes r ON r.channel_id=c.id WHERE c.channel_key=${p.channel} AND c.surface_scope='public_media' AND r.event_key=${p.event} FOR SHARE OF c,r`;
    if(rows.length>1)throw Error('ambiguous');
    if(rows.length!==1||!rows[0].enabled){result.skipped++;result.rows.push({channel:p.channel,event:p.event,outcome:'skipped'});continue;}
    const inserted=await tx`INSERT INTO public.media_social_event_templates(event_key,channel_id,template_text) VALUES(${p.event},${rows[0].id}::uuid,${p.text}) ON CONFLICT(event_key,channel_id) DO NOTHING RETURNING event_key`;
    const [saved]=await tx`SELECT template_text FROM public.media_social_event_templates WHERE event_key=${p.event} AND channel_id=${rows[0].id}::uuid`;
    if(!saved||(inserted.length&&saved.template_text!==p.text))throw Error('receipt');
    const outcome=inserted.length?'inserted':'preserved';result[outcome]++;result.rows.push({channel:p.channel,event:p.event,outcome,channelEnabled:rows[0].channel_enabled,nonblank:!!saved.template_text.trim()});
   }
   return result;
  });
  return json(receipt);
 }catch(e){return json({ok:false,errorCode:/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:'restore_not_confirmed'},409);}
 finally{if(sql)await sql.end({timeout:1}).catch(()=>{});}
}};
