import {withFactsportPostgres} from '@/lib/adapters/postgres-client';
import {approvedCrestSource} from '@/lib/media/team-crest-source.mjs';
import {getTeamCrest} from '@/lib/media/team-crest-cache';
export const runtime='edge';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const src=new URL(request.url).searchParams.get('src');
 let known=false;
 const crest=await getTeamCrest(src,async source=>{
  try{return await withFactsportPostgres(async sql=>{
   const [row]=await sql`SELECT EXISTS(SELECT 1 FROM public.matches WHERE home_logo=${source} OR away_logo=${source}) OR EXISTS(SELECT 1 FROM public.public_competition_standings WHERE team_crest=${source}) OR EXISTS(SELECT 1 FROM public.public_competition_player_stats WHERE team_crest=${source}) AS known`;
   known=row?.known===true;
   return known;
  });}catch{return false;}
 });
 if(!crest && known && approvedCrestSource(src))return Response.redirect(approvedCrestSource(src)!,302);
 if(!crest)return new Response('Not found',{status:404,headers:{'Cache-Control':'public, max-age=120'}});
 return new Response(new Uint8Array(crest.bytes),{headers:{'Content-Type':crest.type,'Cache-Control':'public, max-age=86400, s-maxage=86400','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}});
}
