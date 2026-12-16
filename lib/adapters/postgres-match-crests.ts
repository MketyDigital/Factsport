import 'server-only';
import {withFactsportPostgres} from './postgres-client';
import {historicalTeamNameVariants} from '../ingestion/factsport-team-identity.mjs';
import {teamCrestUrl} from '../media/team-crest-source.mjs';
import {fillMissingMatchCrests} from '../media/team-crest-recovery.mjs';

type Sql=Parameters<Parameters<typeof withFactsportPostgres>[0]>[0];
/** Bounded read-only batch lookup; no provider requests or fixture writes. */
export async function hydrateMatchCrests<T extends Record<string,any>>(sql:Sql,rows:T[]):Promise<T[]>{
 const leagues=new Set<string>(),names=new Set<string>();
 for(const row of rows){
  if(typeof row.league!=='string')continue;
  for(const side of ['home','away'] as const){
   const name=row[side+'_team'];
   if(teamCrestUrl(row[side+'_logo'])||typeof name!=='string'||!name.trim())continue;
   leagues.add(row.league);
   for(const variant of historicalTeamNameVariants(name))names.add(variant);
  }
 }
 if(!names.size||names.size>6000||leagues.size>40)return rows;
 try{
  const leagueList=Array.from(leagues),nameList=Array.from(names);
  const candidates=await sql`
   SELECT league_name AS league, team_name AS team, team_short_name AS short_name, team_crest AS crest, team_id::text AS team_id, 'standings' AS origin
   FROM public.public_competition_standings
   WHERE league_name=ANY(${sql.array(leagueList)}::text[]) AND team_crest IS NOT NULL
      AND (lower(team_name)=ANY(${sql.array(nameList)}::text[]) OR lower(team_short_name)=ANY(${sql.array(nameList)}::text[]))
   UNION
   SELECT league, home_team, NULL::text, home_logo, NULL::text, 'history'
   FROM public.matches WHERE league=ANY(${sql.array(leagueList)}::text[]) AND match_date>=now()-interval '2 years'
      AND home_logo IS NOT NULL AND lower(home_team)=ANY(${sql.array(nameList)}::text[])
   UNION
   SELECT league, away_team, NULL::text, away_logo, NULL::text, 'history'
   FROM public.matches WHERE league=ANY(${sql.array(leagueList)}::text[]) AND match_date>=now()-interval '2 years'
      AND away_logo IS NOT NULL AND lower(away_team)=ANY(${sql.array(nameList)}::text[])
   LIMIT 6001
  `;
  if(candidates.length>6000)return rows;
  return fillMissingMatchCrests(rows,candidates) as T[];
 }catch{return rows;}
}
