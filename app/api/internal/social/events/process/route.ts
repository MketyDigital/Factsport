import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { withFactsportMediaAutomationPostgres } from '@/lib/adapters/postgres-client';
import {processNextDailySocial} from '@/lib/media/process-daily-social.mjs';
import { processNextMatchSocialTransition } from '@/lib/media/process-match-social-transition.mjs';

export const runtime='edge';
export const dynamic='force-dynamic';
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});

async function authorized(request:Request){
  const b=env as unknown as Record<string,unknown>;
  const binding=b.FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE as {connectionString?:string}|undefined;
  if(!binding?.connectionString)return false;
  const expected=typeof b.FACTSPORT_MEDIA_AUTOMATION_TOKEN==='string'?b.FACTSPORT_MEDIA_AUTOMATION_TOKEN:'';
  const header=request.headers.get('authorization')||'';
  const supplied=header.startsWith('Bearer ')?header.slice(7):'';
  if(expected.length<32||expected.length>4096||!supplied||supplied.length>4096)return false;
  const encoder=new TextEncoder();
  const [a,bHash]=await Promise.all([expected,supplied].map(v=>crypto.subtle.digest('SHA-256',encoder.encode(v))));
  const x=new Uint8Array(a),y=new Uint8Array(bHash);
  let difference=0;
  for(let i=0;i<x.length;i++)difference|=x[i]^y[i];
  return difference===0;
}

export async function POST(request:Request){
  if(!(await authorized(request)))return respond({error:'Not found'},404);
  let command:unknown;
  try{
    const raw=await request.text();
    if(raw.length>1024)return respond({error:'Invalid request'},400);
    command=JSON.parse(raw);
  }catch{return respond({error:'Invalid request'},400);}
  const b=env as unknown as Record<string,unknown>;
  const keys=command&&typeof command==='object'&&!Array.isArray(command)?Object.keys(command):[];
  if(keys.length===1&&keys[0]==='probe'&&(command as {probe?:unknown}).probe===true){
    if(env.FACTSPORT_ENVIRONMENT!=='staging')return respond({error:'Not found'},404);
    try{
      const result=await withFactsportMediaAutomationPostgres(async sql=>{
        const [r]=await sql`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_media_automation_writer_app'
          AND pg_has_role(current_user,'factsport_v2_media_automation_writer','USAGE') AS identity_ok,
          (SELECT capture_enabled FROM public.media_social_capture_control WHERE singleton_id=1) AS capture_enabled`;
        if(r?.identity_ok!==true||typeof r.capture_enabled!=='boolean')throw Error('identity_or_gate_missing');
        return {status:'probe',identityOk:true,captureEnabled:r.capture_enabled,runtimeEnabled:b.FACTSPORT_MEDIA_AUTOMATION_READY==='true'};
      });
      return respond(result);
    }catch{return respond({error:'Match event probe not confirmed'},503);}
  }
  if(b.FACTSPORT_MEDIA_AUTOMATION_READY!=='true')return respond({error:'Not found'},404);
  if(env.FACTSPORT_ENVIRONMENT==='staging'&&b.FACTSPORT_SOCIAL_RELEASE_PREPARED==='true'&&keys.length===2&&keys.includes('dailyType')&&keys.includes('mode')){
    const input=command as {dailyType?:string;mode?:string};
    if(!['daily_fixtures','daily_results'].includes(input.dailyType||'')||!['preview','prepare'].includes(input.mode||''))return respond({error:'Invalid daily preparation'},400);
    try{return respond(await withFactsportMediaAutomationPostgres(sql=>processNextDailySocial(sql,{prepareType:input.dailyType!,preview:input.mode==='preview'})));}
    catch{return respond({error:'Daily preparation not confirmed'},503);}
  }
  if(keys.length!==1||keys[0]!=='execute'||(command as {execute?:unknown}).execute!==true)return respond({error:'Explicit execution required'},400);
  try{
    const result=await withFactsportMediaAutomationPostgres(async sql=>{
      const daily=await processNextDailySocial(sql);
      return daily.status==='queued'?daily:processNextMatchSocialTransition(sql);
    });
    return respond(result);
  }catch{return respond({error:'Match event processing not confirmed'},503);}
}
