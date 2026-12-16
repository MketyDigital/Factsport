import 'server-only';
import {withFactsportPostgres} from './postgres-client';
import {historicalTeamNameVariants} from '../ingestion/factsport-team-identity.mjs';
import {teamCrestUrl} from '../media/team-crest-source.mjs';
import {fillMissingMatchCrests,crestEvidenceLeagues} from '../media/team-crest-recovery.mjs';

type Sql=Parameters<Parameters<typeof withFactsportPostgres>[0]>[0];
/** Bounded read-only batch lookup; no provider requests or fixture writes. */
export async function hydrateMatchCrests<T extends Record<string,any>>(sql:Sql,rows:T[]):Promise<T[]>{
 // Resolve smaller independent competition groups instead of abandoning an
 // entire snapshot when the global alias expansion exceeds its safety bound.
 const groups=new Map<string,T[]>();
 for(const row of rows){
  if(typeof row.league!=='string')continue;
  const bucket=groups.get(row.league)||[];bucket.push(row);groups.set(row.league,bucket);
 }
 if(groups.size>40)return rows;
 const filled=new Map<T,T>();
 for(const bucket of Array.from(groups.values()))for(let i=0;i<bucket.length;i+=20){
  const part=bucket.slice(i,i+20);
  const result=await hydrateCrestBatch<T>(sql,part);
  part.forEach((row,index)=>filled.set(row,result[index]));
 }
 return rows.map(row=>filled.get(row)||row);
}
async function hydrateCrestBatch<T extends Record<string,any>>(sql:Sql,rows:T[]):Promise<T[]>{
 const leagues=new Set<string>(),names=new Set<string>();
 for(const row of rows){
  if(typeof row.league!=='string')continue;
  for(const side of ['home','away'] as const){
   const name=row[side+'_team'];
   if(teamCrestUrl(row[side+'_logo'])||typeof name!=='string'||!name.trim())continue;
   for(const league of crestEvidenceLeagues(row.league))leagues.add(league);
   for(const variant of historicalTeamNameVariants(name))names.add(variant);
  }
 }
 if(!names.size||names.size>6000||leagues.size>40)return rows;
 try{
  const leagueJson=JSON.stringify(Array.from(leagues)),nameJson=JSON.stringify(Array.from(names));
  const candidates=await sql`
   SELECT DISTINCT league_name AS league, team_name AS team, team_short_name AS short_name, team_crest AS crest, team_id::text AS team_id, 'standings' AS origin
   FROM public.public_competition_standings
   WHERE league_name=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND team_crest IS NOT NULL
      AND (lower(team_name)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb))) OR lower(team_short_name)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb))))
   UNION
   SELECT DISTINCT league, home_team, NULL::text, home_logo, NULL::text, 'history'
   FROM public.matches WHERE league=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND match_date>=now()-interval '2 years'
      AND home_logo IS NOT NULL AND lower(home_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb)))
   UNION
   SELECT DISTINCT league, away_team, NULL::text, away_logo, NULL::text, 'history'
   FROM public.matches WHERE league=ANY(ARRAY(SELECT jsonb_array_elements_text(${leagueJson}::text::jsonb))) AND match_date>=now()-interval '2 years'
      AND away_logo IS NOT NULL AND lower(away_team)=ANY(ARRAY(SELECT jsonb_array_elements_text(${nameJson}::text::jsonb)))
   LIMIT 6001
  `;
  if(candidates.length>6000)return rows;
  return fillMissingMatchCrests(rows,candidates) as T[];
 }catch(error){
  console.warn('Factsport crest evidence lookup failed', /^[0-9A-Z]{5}$/.test(String((error as any)?.code||'')) ? (error as any).code : 'query');
  return rows;
 }
}

export async function hydrateStandingCrests<T extends Record<string,any>>(sql:Sql,rows:T[]):Promise<T[]>{
 const fixtures=rows.map(row=>({league:row.league_name,home_team:row.team_name,home_logo:row.team_crest,away_team:row.team_name,away_logo:row.team_crest}));
 const hydrated=await hydrateMatchCrests(sql,fixtures);
 return rows.map((row,i)=>({...row,team_crest:hydrated[i].home_logo||row.team_crest||null}));
}
