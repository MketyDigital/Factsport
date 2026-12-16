import 'server-only';
import {env} from 'cloudflare:workers';
import {hydrateMatchCrests} from '@/lib/adapters/postgres-match-crests';
import {withFactsportPostgres} from '@/lib/adapters/postgres-client';
import {getTeamCrest,crestDataUri} from './team-crest-cache';
import {sameTeamIdentity} from '@/lib/ingestion/factsport-team-identity.mjs';
import {validImageSignature,imageDimensions} from './image-inspection';
import {PhotonImage,SamplingFilter,resize,gaussian_blur} from '@cf-wasm/photon/edge-light';
type MatchIdentity={id?:string;home_team?:string;away_team?:string};
export type MatchPosterAssets={home?:string;away?:string;background?:string;brand?:string};
function dataUri(type:string,bytes:Uint8Array){
 let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...Array.from(bytes.subarray(i,i+8192)));
 return 'data:'+type+';base64,'+btoa(raw);
}
async function repoAssetBytes(path:string,type:string,max:number){
 try{
  const assets=(env as unknown as {ASSETS?:{fetch:(r:Request)=>Promise<Response>}}).ASSETS;
  const response=await assets?.fetch(new Request('https://factsport.com'+path));
  if(!response?.ok||Number(response.headers.get('content-length')||0)>max)return undefined;
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length>max||!validImageSignature(type,bytes))return undefined;
  return bytes;
 }catch{return undefined;}
}
async function repoAsset(path:string,type:string,max:number){
 const bytes=await repoAssetBytes(path,type,max);
 return bytes?dataUri(type,bytes):undefined;
}

// Soften only the local stadium photograph before compositing the poster.
// At 600px working width, a two-pixel Gaussian blur is approximately four
// pixels at the 1200px artwork width: subtle depth, not an obscured stadium.
let softenedStadium:string|undefined;
async function loadSoftenedStadium(){
 if(softenedStadium)return softenedStadium;
 const bytes=await repoAssetBytes('/tournaments/default-bg.jpg','image/jpeg',700000);
 if(!bytes)return undefined;
 const dimensions=imageDimensions('image/jpeg',bytes);
 if(!dimensions)return undefined;
 let original:PhotonImage|null=null,scaled:PhotonImage|null=null;
 try{
  original=PhotonImage.new_from_byteslice(bytes);
  if(original.get_width()!==dimensions.width||original.get_height()!==dimensions.height)return undefined;
  const width=600;
  const height=Math.max(1,Math.round(dimensions.height*width/dimensions.width));
  if(height>1200)return undefined;
  scaled=resize(original,width,height,SamplingFilter.Lanczos3);
  gaussian_blur(scaled,2);
  const jpeg=new Uint8Array(scaled.get_bytes_jpeg(85));
  if(jpeg.length>700000||!validImageSignature('image/jpeg',jpeg))return undefined;
  softenedStadium=dataUri('image/jpeg',jpeg);
  return softenedStadium;
 }catch{
  // An unavailable photo must never interrupt a live delivery. The shared
  // renderer already has a local vector-scene fallback.
  return undefined;
 }finally{
  try{scaled?.free()}catch{}
  try{original?.free()}catch{}
 }
}
export async function loadMatchPosterAssets(match:MatchIdentity):Promise<MatchPosterAssets>{
 const local=Promise.all([loadSoftenedStadium(),repoAsset('/logo.png','image/png',500000)]);
 let logos:(string|undefined)[]=[];
 const matchId=match.id;
 if(matchId&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)){
  try{
   const row=await withFactsportPostgres(async sql=>{
    const rows=await sql`SELECT league,home_team,away_team,home_logo,away_logo FROM public.matches WHERE id=${matchId}::uuid`;
    return (await hydrateMatchCrests(sql,rows))[0];
   });
   if(row&&sameTeamIdentity(row.home_team,match.home_team)&&sameTeamIdentity(row.away_team,match.away_team)){
    // Both URL values are retrieved from the immutable event's canonical
    // match identity; no user-supplied URL is fetched.
    logos=await Promise.all([row.home_logo,row.away_logo].map(async url=>crestDataUri(await getTeamCrest(url,async()=>true))));
   }
  }catch{/* team-name fallback, never block an existing social route */}
 }
 const [background,brand]=await local;
 return {home:logos[0],away:logos[1],background,brand};
}
