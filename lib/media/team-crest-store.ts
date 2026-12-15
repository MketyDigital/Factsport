import {approvedCrestSource} from './team-crest-source.mjs';
import {imageDimensions,validImageSignature} from './image-inspection';
type Stored={arrayBuffer:()=>Promise<ArrayBuffer>;httpMetadata?:{contentType?:string};uploaded:Date;};
export type Bucket={get:(key:string)=>Promise<Stored|null>;put:(key:string,bytes:ArrayBuffer,opts:{httpMetadata:{contentType:string;cacheControl:string}})=>Promise<unknown>};
const MAX=350000;
const TTL=30*24*60*60*1000;
type Crest={bytes:Uint8Array;type:string};
function valid(type:string,bytes:Uint8Array) {
 if(type==='image/svg+xml'){
  // Never serve active or externally referencing SVG. Restrict to static
  // vector content, with CSP sandbox on the public response as defense in depth.
  const svg=new TextDecoder().decode(bytes);
  return /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(svg)&&
   !/<!DOCTYPE|<!ENTITY|<\s*(?:script|foreignObject|iframe|object|embed|image|style|animate|set|use)\b|\bon[a-z]+\s*=|\b(?:href|src)\s*=|url\s*\(/i.test(svg);
 }
 const d=imageDimensions(type,bytes);
 return validImageSignature(type,bytes)&&!!d&&d.width<=1200&&d.height<=1200;
}
async function limitedBody(response:Response){
 if(!response.body||Number(response.headers.get('content-length')||0)>MAX)return null;
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX)return null;parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const out=new Uint8Array(total);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.length;}return out;
}
export async function getStoredTeamCrest(bucket:Bucket|undefined,value:unknown, authorizeMiss: (source:string)=>Promise<boolean>, refresh=false, report:(reason:string)=>void=()=>{}):Promise<Crest|null>{
 const source=approvedCrestSource(value);if(!source){report('source_not_approved');return null;}
 if(!bucket){report('bucket_missing');return null;}
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source))),b=>b.toString(16).padStart(2,'0')).join('');
 const key='team-crests/v1/'+hash;
 let previous:Crest|null=null;
 try{
  const cached=await bucket.get(key);
  if(cached){
   const bytes=new Uint8Array(await cached.arrayBuffer()),type=cached.httpMetadata?.contentType||'';
   if(bytes.length<=MAX&&valid(type,bytes)){previous={bytes,type};if(!refresh&&Date.now()-new Date(cached.uploaded).getTime()<TTL){report('cached');return previous;}}
  }
 }catch{report('cache_read_failed');}
 try{
  if(!await authorizeMiss(source)){report('source_not_authorized');return previous;}
  const response=await fetch(source,{redirect:'manual',signal:AbortSignal.timeout(5000),headers:{Accept:'image/png,image/jpeg,image/webp,image/svg+xml'}});
  // Manual mode is supported on our pinned Worker date. Reject all redirects.
  if(response.status>=300&&response.status<400){report('upstream_redirect_'+response.status);return previous;}
  if(!response.ok){report('upstream_http_'+response.status);return previous;}
  const type=response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()||'';
  const bytes=await limitedBody(response);
  if(!bytes){report('body_missing_or_oversize');return previous;}
  if(!valid(type,bytes)){report('invalid_'+(type==='image/svg+xml'?'svg':type==='image/png'?'png':type==='image/jpeg'?'jpeg':type==='image/webp'?'webp':'mime'));return previous;}
  try{await bucket.put(key,new Uint8Array(bytes).buffer,{httpMetadata:{contentType:type,cacheControl:'public, max-age=86400'}});;report('stored');}catch{report('r2_write_failed');/* preserve a valid provider response */}
  return {bytes,type};
 }catch{report('upstream_transport_failed');return previous;}
}
export function crestDataUri(crest:Crest|null){
 // Satori accepts raster data URLs. Keep complex SVG/WebP out of the
 // social render path; a team-name fallback must remain available.
 if(!crest||!['image/png','image/jpeg'].includes(crest.type))return undefined;
 let raw='';for(let i=0;i<crest.bytes.length;i+=8192)raw+=String.fromCharCode(...Array.from(crest.bytes.subarray(i,i+8192)));
 return 'data:'+crest.type+';base64,'+btoa(raw);
}
