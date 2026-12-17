// Exercise the exact tagged SQL template in disposable PostgreSQL, not a copy.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import postgres from 'postgres';
const url=process.env.DATABASE_URL;
if(url!=='postgresql://postgres:factsport-ci-only-password@127.0.0.1:5432/factsport_v2')throw Error('Disposable DB only');
const source=fs.readFileSync('lib/adapters/postgres-homepage.ts','utf8');
const block=source.split('export async function listCurrentCompetitionLeaderboardSnapshot(')[1]?.split('export async function listCurrentCompetitionDirectory')[0];
const template=block?.match(/sql\x60([\s\S]*?)\x60/)?.[1];
if(!template)throw Error('Missing exact SQL template');
let n=0;
const query=template.replace(/\$\{(leagueCode|edition \?\? null)\}/g,()=>'$'+(++n));
assert.equal(n,3);
assert.ok(!query.includes('\x24{'));
const sql=postgres(url,{max:1,prepare:true});
try{
 await sql.begin(async tx=>{
  await tx`SET LOCAL ROLE factsport_v2_competition_writer`;
  await tx`INSERT INTO public.competition_player_stats(league_code,league_name,season,player_id,player_name,team_name,goals,assists,appearances,is_current,source,source_updated_at)
  SELECT 'M436TEST','Disposable competition','2026','espn:'||n,'Player '||n,'Test team',n,10-n,n,true,'espn',now() FROM generate_series(1,9)n`;
  await tx`INSERT INTO public.competition_player_stats(league_code,league_name,season,player_id,player_name,team_name,goals,assists,is_current,source,source_updated_at)
  VALUES ('M436TEST','Disposable competition','2025','espn:old','Older player','Test team',99,99,false,'espn',now()),
  ('M436TEST','Disposable competition','2026','espn:stale','Stale player','Test team',100,100,true,'espn',now()-interval '37 hours'),
  ('M436TEST','Disposable competition','2026','espn:null','Null goals','Test team',NULL,11,true,'espn',now()),
  ('M436TEST','Disposable competition','2026','espn:zero','Zero stats','Test team',0,0,true,'espn',now()),
  ('M436OTHER','Other competition','2026','espn:other','Other player','Test team',200,200,true,'espn',now())`;
  await tx`RESET ROLE`;
  await tx`SET LOCAL ROLE factsport_v2_reader`;
  const [priv]=await tx`SELECT has_table_privilege(current_user,'public.competition_player_stats','SELECT') AS private_read,has_table_privilege(current_user,'public.public_competition_player_stats','SELECT') AS public_read`;
  assert.equal(priv.private_read,false);assert.equal(priv.public_read,true);
  const rows=await tx.unsafe(query,['M436TEST',null,null]);
  const goals=rows.filter(x=>x.stat==='goals'),assists=rows.filter(x=>x.stat==='assists');
  assert.deepEqual(goals.map(x=>x.value),[9,8,7,6,5]);
  assert.deepEqual(assists.map(x=>x.value),[11,9,8,7,6]);
  assert.equal(assists[0].player_id,'espn:null');
  assert.ok(rows.every(x=>x.season==='2026'));
  assert.deepEqual(await tx.unsafe(query,['M436TEST','2026','2026']),rows);
  assert.equal((await tx.unsafe(query,['M436TEST','2025','2025'])).length,0);
  assert.equal((await tx.unsafe(query,['M436EMPTY',null,null])).length,0);
  console.log(JSON.stringify({ok:true,exactQuery:true,readerRestricted:true,goals:goals.length,assists:assists.length,nullGoalAssister:true,staleExcluded:true,editionIsolated:true,emptyCompetition:true}));
  // Ensure the transaction never commits fixtures to the disposable database.
  throw new Error('EXPECTED_ROLLBACK');
 }).catch(e=>{if(e.message!=='EXPECTED_ROLLBACK')throw e;});
}finally{await sql.end();}
