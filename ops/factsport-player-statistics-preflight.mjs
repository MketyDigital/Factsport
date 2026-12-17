// M431 read-only provider normalization and disposable database exercise.
// This script is copied to the exact reviewed source root by CI.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {COMPETITION_STATISTICS} from './lib/media/competition-statistics.mjs';
import {normalizeEspnPlayerLeaders} from './lib/ingestion/factsport-player-leaders.mjs';
import {createProviderReader} from './workers/factsport-competition-sync.mjs';
import {savePlayerSnapshot} from './workers/factsport-player-stats-sync.mjs';

const mode=process.argv[2],out=process.argv[3];
if(!out||!['provider','disposable'].includes(mode))throw Error('mode or receipt missing');
function write(result){fs.writeFileSync(out,JSON.stringify(result,null,2));}
function specimen(year=2026){
 const l=(id,value)=>({value,athlete:{id:String(id),displayName:'CI Player '+id,team:{id:'99',displayName:'CI Team',abbreviation:'CI',logos:[]},statistics:[{name:'appearances',value:15}]}});
 return {league:{slug:'eng.1'},season:{year},stats:[{name:'goalsLeaders',leaders:[l(1,10),l(2,3)]},{name:'assistsLeaders',leaders:[l(3,8),l(1,2)]}]};
}
if(mode==='disposable'){
 if(process.env.FACTSPORT_DISPOSABLE_STATS_TEST!=='1')throw Error('disposable guard');
 const base=new URL(process.env.DATABASE_URL||'');
 if(base.hostname!=='127.0.0.1'||base.port!=='5432'||base.pathname!=='/factsport_v2'||base.username!=='postgres')throw Error('not isolated local postgres');
 const admin=postgres(base.toString(),{max:1});
 let writer,reader;
 try{
  await admin`CREATE ROLE factsport_v2_competition_app LOGIN INHERIT PASSWORD 'factsport-ci-only-password'`;
  await admin`GRANT factsport_v2_competition_writer TO factsport_v2_competition_app`;
  await admin`CREATE ROLE factsport_ci_stats_reader LOGIN INHERIT PASSWORD 'factsport-ci-only-password'`;
  await admin`GRANT factsport_v2_reader TO factsport_ci_stats_reader`;
  const url=new URL(base);url.username='factsport_v2_competition_app';
  writer=postgres(url.toString(),{max:1});
  const rurl=new URL(base);rurl.username='factsport_ci_stats_reader';
  reader=postgres(rurl.toString(),{max:1});
  const [identity]=await writer`SELECT current_user AS user, current_database() AS db, has_table_privilege(current_user,'public.competition_player_stats','SELECT,INSERT,UPDATE') AS can_write, has_any_column_privilege(current_user,'public.matches','UPDATE') AS can_update_matches, has_table_privilege(current_user,'public.competition_player_stats','DELETE') AS can_delete_stats`;
  assert.equal(identity.user,'factsport_v2_competition_app');assert.equal(identity.db,'factsport_v2');assert.equal(identity.can_write,true);assert.equal(identity.can_update_matches,false);assert.equal(identity.can_delete_stats,false);
  const [ledger]=await admin`SELECT count(*)::integer AS count,max(version)::integer AS last FROM public.factsport_schema_migrations`;
  assert.deepEqual(ledger,{count:79,last:78});
  const snapshot=normalizeEspnPlayerLeaders(specimen(),'PL');
  assert.ok(snapshot);assert.equal(snapshot.rows.length,3);
  assert.deepEqual(await savePlayerSnapshot(writer,snapshot),{state:'updated',rows:3});
  const rows=await reader`SELECT player_id,goals,assists,appearances FROM public.public_competition_player_stats WHERE league_code='PL' AND season='2026' ORDER BY player_id`;
  assert.deepEqual([...rows],[{player_id:'espn:1',goals:10,assists:2,appearances:15},{player_id:'espn:2',goals:3,assists:null,appearances:15},{player_id:'espn:3',goals:null,assists:8,appearances:15}]);
  assert.deepEqual(await savePlayerSnapshot(writer,snapshot),{state:'updated',rows:3});
  assert.deepEqual(await savePlayerSnapshot(writer,normalizeEspnPlayerLeaders(specimen(2025),'PL')),{state:'older_edition_preserved',rows:0});
  const newer=normalizeEspnPlayerLeaders(specimen(2027),'PL');
  assert.deepEqual(await savePlayerSnapshot(writer,newer),{state:'updated',rows:3});
  const current=await reader`SELECT season,count(*)::integer AS rows FROM public.public_competition_player_stats WHERE league_code='PL' GROUP BY season`;
  assert.deepEqual([...current],[{season:'2027',rows:3}]);
  const historical=await writer`SELECT count(*)::integer AS rows FROM public.competition_player_stats WHERE league_code='PL' AND season='2026' AND NOT is_current`;
  assert.equal(historical[0].rows,3);
  let denied=false;try{await reader`SELECT player_id FROM public.competition_player_stats LIMIT 1`;}catch(e){denied=e.code==='42501';}assert.equal(denied,true);
  const result={ok:true,mode,ledger,writerRestricted:true,readerViewOnly:true,nullableGoalsAndAssists:true,idempotent:true,olderEditionPreserved:true,historyRetained:true,currentEditionIsolated:true};write(result);console.log(JSON.stringify(result));
 }finally{await Promise.all([admin,writer,reader].filter(Boolean).map(s=>s.end({timeout:1})));}
}else{
 const get=createProviderReader({spacingMs:1500}),competitions=[];
 for(const [code,[league,slug]] of Object.entries(COMPETITION_STATISTICS)){
  const response=await get('https://site.api.espn.com/apis/site/v2/sports/soccer/'+slug+'/statistics');
  const p=response.payload;
  const normalized=response.ok?normalizeEspnPlayerLeaders(p,code):null;
  const cats=Array.isArray(p?.stats)?p.stats.map(x=>({name:x?.name??null,entries:Array.isArray(x?.leaders)?x.leaders.length:null})):null;
  const knownUnavailable=code==='CDF'&&response.ok&&p?.league?.slug===slug&&(!Array.isArray(p.stats)||p.stats.length===0);
  const item={code,league,http:response.status,providerLeague:p?.league?.slug??null,providerSeason:p?.season?.year??null,categories:cats,state:normalized?'validated':knownUnavailable?'provider_no_leaderboards':'invalid_or_unavailable',rows:normalized?.rows.length??0,goals:normalized?.rows.filter(x=>x.goals>0).length??0,assists:normalized?.rows.filter(x=>x.assists>0).length??0,appearances:normalized?.rows.filter(x=>x.appearances!==null).length??0,crests:normalized?.rows.filter(x=>x.team_crest).length??0};
  competitions.push(item);console.log(JSON.stringify(item));write({mode,competitions});
 }
 const validated=competitions.filter(x=>x.state==='validated').length,unsupported=competitions.filter(x=>x.state==='provider_no_leaderboards').length;
 const result={ok:validated+unsupported===30&&validated>=29,mode,summary:{competitions:competitions.length,validated,unsupported,failed:30-validated-unsupported},competitions};
 write(result);console.log(JSON.stringify({summary:result.summary}));if(!result.ok)process.exitCode=1;
}
