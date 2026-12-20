import 'server-only';
import { readCrestProvider } from '@/lib/ingestion/factsport-espn-crest-repair.mjs';
import { normalizeEspnEditorialSupplement, discoverEspnMeetingCandidates, verifyEspnHistoricalMeeting, mergeVerifiedMeetingRows } from '@/lib/media/espn-editorial-supplement.mjs';

import { normalizePlayerMatchPerformances, type PlayerMatchPerformances } from '@/lib/media/player-match-performances.mjs';

type Supplement = NonNullable<ReturnType<typeof normalizeEspnEditorialSupplement>> & {playerPerformances?:PlayerMatchPerformances};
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
  const key=new Request('https://factsport.com/__internal-cache/editorial-espn-v4/'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''));
  try {
    const hit=await cache?.match(key);
    if(hit)return await hit.json() as Supplement;
  } catch { /* cache failure cannot block provider or canonical data */ }
  try{
    const url=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
    url.searchParams.set('event',fixture.espn_id);
    const signal=AbortSignal.timeout(3500);
    const provider=await readCrestProvider(url,(input,options)=>globalThis.fetch(input,{...options,signal}));
    if(!provider.data)return null;
    const result:Supplement|null=normalizeEspnEditorialSupplement(provider.data,fixture);
    if(result){
      const performances=normalizePlayerMatchPerformances(provider.data,fixture);
      if(performances)result.playerPerformances=performances;
    }
    if(result&&result.historicalRows.length<5){
      const known=new Set(result.historicalRows.map(row=>String(row.espn_id)));
      const candidates=discoverEspnMeetingCandidates(provider.data,fixture).filter(c=>!known.has(c.id)).slice(0,5-result.historicalRows.length);
      // All supplemental requests share one short deadline and are read-only.
      const historical=await Promise.all(candidates.map(async c=>{
        try{
          const historicalUrl=new URL('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary');
          historicalUrl.searchParams.set('event',c.id);
          const extra=await readCrestProvider(historicalUrl,(input,options)=>globalThis.fetch(input,{...options,signal}));
          return verifyEspnHistoricalMeeting(extra.data,c);
        }catch{return null;}
      }));
      result.historicalRows=mergeVerifiedMeetingRows(result.historicalRows,historical.filter(Boolean));
    }
    if(result){try{await cache?.put(key,new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=120'}}));}catch{/* best effort */}}
    return result;
  }catch{return null;}
}
