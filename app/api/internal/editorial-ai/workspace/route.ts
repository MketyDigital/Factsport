import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { isEditorialAiAutomationAuthorized } from '../_auth';
import { verifyAdminNewsroomPayload, loadAdminSocial, loadAdminSettings, loadAdminAiSettings, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';

export const runtime='edge';
export const dynamic='force-dynamic';

// Staging-only; no session bypass for any actual admin page or data API.
// The existing automation bearer may only receive fixed readiness booleans and safe error codes.
export async function GET(request: Request) {
  const headers={'Cache-Control':'private, no-store'};
  if(env.FACTSPORT_ENVIRONMENT!=='staging'||!(await isEditorialAiAutomationAuthorized(request))) return NextResponse.json({error:'Not found'},{status:404,headers});
  const checks=[['newsroom',verifyAdminNewsroomPayload],['social',loadAdminSocial],['settings',loadAdminSettings],['ai_keys',loadAdminAiSettings]] as const;
  const receipts: Array<{workspace:string;ok:boolean;code?:string;legacyRoleTransport?:string}>=[];
  for(const [workspace,load] of checks){
    try{const result=await load();receipts.push({workspace,ok:true,...(workspace==='newsroom'&&result&&typeof result==='object'&&'legacyRoleTransport' in result?{legacyRoleTransport:String(result.legacyRoleTransport)}:{})});}
    catch(error){receipts.push({workspace,ok:false,code:adminReadErrorCode(error)});}
  }
  const ok=receipts.every(r=>r.ok);
  return NextResponse.json({ok,receipts},{status:ok?200:503,headers});
}
