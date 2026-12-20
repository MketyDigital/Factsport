// Disposable PostgreSQL: execute both exact production guards with synthetic rows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import postgres from 'postgres';
const source=fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
const queries=[...source.matchAll(/SELECT 1 FROM public\.media_ai_generation_runs WHERE task=\$\{task\}\s+AND status IN \('generating','needs_reconciliation'\)[\s\S]*?LIMIT 1/g)].map(m=>m[0].replace(/\s+/g,' '));
assert.equal(queries.length,2);assert.equal(queries[0],queries[1]);
const query=queries[0].replace('$'+'{task}','$1').replace('$'+'{scheduler}','$2').replace('$'+'{candidate.subjectKey}','$3');
assert.ok(!query.includes('$'+'{'));
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:true});
const cases=[
 ['old unlinked different subject',true,'needs_reconciliation','daily-2026-12-17',30,false,false],
 ['manual still blocked',false,'needs_reconciliation','daily-2026-12-17',30,false,true],
 ['same subject',true,'needs_reconciliation','daily-2026-12-20',30,false,true],
 ['same subject retry alias',true,'needs_reconciliation','daily-2026-12-20-retry1',30,false,true],
 ['recent failure',true,'needs_reconciliation','daily-2026-12-17',2,false,true],
 ['active generating lease',true,'generating','daily-2026-12-17',30,false,true],
 ['linked article',true,'needs_reconciliation','daily-2026-12-17',30,true,true],
 ['terminal skipped',true,'skipped','daily-2026-12-17',2,false,false],
];
try{
 for(const [name,scheduler,status,subject,age,linked,expected] of cases){
  const rollback=Error('intentional rollback');
  try{await sql.begin(async tx=>{
   const [article]=linked?await tx.unsafe("INSERT INTO public.editorial_articles(slug,title) VALUES('m443-fixture','Synthetic editorial fixture') RETURNING id"):[{id:null}];
   await tx.unsafe("INSERT INTO public.media_ai_generation_runs(run_key,task,subject_key,source_fingerprint,status,source_snapshot,article_id,updated_at) VALUES('m443-synthetic-run-key','editorial-preview',$1,$2,$3,'{}'::jsonb,$4,now()-$5::int*interval '1 hour')",[subject,'a'.repeat(64),status,article.id,age]);
   await tx.unsafe('SET LOCAL ROLE factsport_v2_editorial_writer');
   const rows=await tx.unsafe(query,['editorial-preview',scheduler,'daily-2026-12-20']);
   assert.equal(rows.length>0,expected,name);
   assert.equal((await tx.unsafe(query,['results-roundup',scheduler,'daily-2026-12-20'])).length,0,'other task isolated');
   throw rollback;
  });}catch(e){if(e!==rollback)throw e;}
 }
 assert.equal(Number((await sql.unsafe('SELECT count(*) FROM public.media_ai_generation_runs'))[0].count),0);
 console.log(JSON.stringify({ok:true,exactGuards:2,cases:cases.map(c=>c[0]),restrictedWriter:true,rollback:true}));
}finally{await sql.end();}
