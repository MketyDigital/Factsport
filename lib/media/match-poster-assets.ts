import 'server-only';
import {env} from 'cloudflare:workers';
import {withFactsportPostgres} from '@/lib/adapters/postgres-client';
import {getTeamCrest,crestDataUri} from './team-crest-cache';
import {sameTeamIdentity} from '@/lib/ingestion/factsport-team-identity.mjs';
import {validImageSignature} from './image-inspection';
type MatchIdentity={id?:string;home_team?:string;away_team?:string};
export type MatchPosterAssets={home?:string;away?:string;background?:string;brand?:string};
function dataUri(type:string,bytes:Uint8Array){
 let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...Array.from(bytes.subarray(i,i+8192)));
 return 'data:'+type+';base64,'+btoa(raw);
}
async function repoAsset(path:string,type:string,max:number){
 try{
  const assets=(env as unknown as {ASSETS?:{fetch:(r:Request)=>Promise<Response>}}).ASSETS;
  const response=await assets?.fetch(new Request('https://factsport.com'+path));
  if(!response?.ok||Number(response.headers.get('content-length')||0)>max)return undefined;
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length>max||!validImageSignature(type,bytes))return undefined;
  return dataUri(type,bytes);
 }catch{return undefined;}
}
export async function loadMatchPosterAssets(match:MatchIdentity):Promise<MatchPosterAssets>{
 const local=Promise.all([repoAsset('/tournaments/default-bg.jpg','image/jpeg',700000),repoAsset('/logo.png','image/png',500000)]);
 let logos:(string|undefined)[]=[];
 const matchId=match.id;
 if(matchId&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)){
  try{
   const row=await withFactsportPostgres(async sql=>{
    const [r]=await sql`SELECT home_team,away_team,home_logo,away_logo FROM public.matches WHERE id=${matchId}::uuid`;
    return r;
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
