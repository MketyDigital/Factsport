import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { withFactsportMediaAutomationPostgres } from '@/lib/adapters/postgres-client';
import { processNextMatchSocialTransition } from '@/lib/media/process-match-social-transition.mjs';

export const runtime='edge';
export const dynamic='force-dynamic';
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});

async function authorized(request:Request){
  const b=env as unknown as Record<string,unknown>;
  const binding=b.FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE as {connectionString?:string}|undefined;
  if(b.FACTSPORT_MEDIA_AUTOMATION_READY!=='true'||!binding?.connectionString)return false;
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
  try{
    const raw=await request.text();
    if(raw.length>1024||JSON.parse(raw)?.execute!==true)return respond({error:'Explicit execution required'},400);
  }catch{return respond({error:'Invalid request'},400);}
  try{
    const result=await withFactsportMediaAutomationPostgres(sql=>processNextMatchSocialTransition(sql));
    return respond(result);
  }catch{return respond({error:'Match event processing not confirmed'},503);}
}
