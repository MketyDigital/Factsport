import 'server-only';
import { normalizeEspnEditorialSupplement } from '@/lib/media/espn-editorial-supplement.mjs';

type Fixture = {id:string;espn_id:string;home_team:string;away_team:string;match_date:string};
type EdgeCache = {default?:{match:(key:Request)=>Promise<Response|undefined>;put:(key:Request,value:Response)=>Promise<void>}};

/** Bounded, read-only supplement for an already linked canonical fixture.
 * Cache only validated projection, no provider payload or predictions.
 */
export async function getEspnEditorialSupplement(fixture:Fixture) {
  if(!/^\d{1,24}$/.test(fixture.espn_id)||!/^[a-f0-9-]{36}$/i.test(fixture.id))return null;
  const cache=(globalThis as typeof globalThis & {caches?:EdgeCache}).caches?.default;
  const identity=JSON.stringify([fixture.id,fixture.espn_id,fixture.home_team,fixture.away_team,fixture.match_date]);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
  const key=new Request('https://factsport.com/__internal-cache/editorial-espn-v1/'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''));
  try {
    const hit=await cache?.match(key);
    if(hit)return await hit.json() as ReturnType<typeof normalizeEspnEditorialSupplement>;
  } catch { /* cache failure cannot block provider or canonical data */ }
  try{
    const url=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
    url.searchParams.set('event',fixture.espn_id);
    const response=await fetch(url,{signal:AbortSignal.timeout(3500),headers:{Accept:'application/json'},cache:'no-store'});
    if(!response.ok||Number(response.headers.get('content-length')||0)>1250000)return null;
    const body=await response.text();
    if(body.length>1250000)return null;
    const result=normalizeEspnEditorialSupplement(JSON.parse(body),fixture);
    if(result){try{await cache?.put(key,new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=120'}}));}catch{/* best effort */}}
    return result;
  }catch{return null;}
}
