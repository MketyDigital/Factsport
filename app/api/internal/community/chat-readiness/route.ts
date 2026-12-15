import {env} from 'cloudflare:workers';
import {mediaChatConfigured,mediaChatWritesEnabled,verifyMediaChatDatabase} from '@/lib/media/community-chat-readiness';

export const runtime='edge';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
export async function POST(request:Request){
 const bindings=env as unknown as Record<string,unknown>;
 const token=typeof bindings.FACTSPORT_MEDIA_AUTOMATION_TOKEN==='string'?bindings.FACTSPORT_MEDIA_AUTOMATION_TOKEN:'';
 const auth=request.headers.get('authorization')||'';
 const supplied=auth.startsWith('Bearer ')?auth.slice(7):'';
 if(token.length<32||supplied.length<32||supplied.length>4096)return new Response(null,{status:404,headers});
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(token)),crypto.subtle.digest('SHA-256',enc.encode(supplied))]);
 let difference=0;const left=new Uint8Array(a),right=new Uint8Array(b);
 for(let i=0;i<left.length;i++)difference|=left[i]^right[i];
 if(difference!==0)return new Response(null,{status:404,headers});
 const configured=mediaChatConfigured(),databaseVerified=await verifyMediaChatDatabase();
 return Response.json({configured,databaseVerified,writesEnabled:mediaChatWritesEnabled(),readinessOnly:true},{headers});
}
