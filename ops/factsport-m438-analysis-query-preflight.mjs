// Execute the actual adapter query against disposable PostgreSQL only.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import postgres from 'postgres';
const url=process.env.DATABASE_URL;
assert.equal(url,'postgresql://postgres:factsport-ci-only-password@127.0.0.1:5432/factsport_v2');
const source=fs.readFileSync('lib/adapters/postgres-editorial.ts','utf8');
const block=source.split('export async function listPublicHomepageAnalysis(')[1]?.split('export async function searchPublicEditorialArticles')[0];
const template=block?.match(/sql\x60([\s\S]*?)\x60/)?.[1];
assert.ok(template);
let n=0;
const query=template.replace(/\$\{(?:new Date\(now.getTime\(\)-7\*86400000\)|now)\.toISOString\(\)\}/g,()=>'$'+(++n));
assert.equal(n,2);assert.ok(!query.includes('\x24{'));
const sql=postgres(url,{max:1,prepare:true});
try{
 await sql.begin(async tx=>{
  const [clock]=await tx.unsafe('SELECT now() AS now');
  const now=new Date(clock.now);
  const [user]=await tx.unsafe('INSERT INTO public.app_users DEFAULT VALUES RETURNING id');
  await tx.unsafe("INSERT INTO public.editorial_articles(slug,title,body_markdown,tags,origin,status,review_status,reviewed_by,reviewed_at,published_at,original_created_at) SELECT 'm438-analysis-'||n,'Disposable analysis '||n,'Test content',ARRAY['Match analysis'],'manual','published','approved',$1,now(),now()-n*interval '1 hour',now()-interval '10 days' FROM generate_series(1,10)n",[user.id]);
  await tx.unsafe("INSERT INTO public.editorial_articles(slug,title,body_markdown,tags,origin,status,review_status,reviewed_by,reviewed_at,published_at) VALUES ('m438-old','Old analysis','Test content',ARRAY['Match analysis'],'manual','published','approved',$1,now(),now()-interval '8 days'),('m438-future','Future analysis','Test content',ARRAY['Match analysis'],'manual','published','approved',$1,now(),now()+interval '1 hour'),('m438-preview','Preview only','Test content',ARRAY['Match preview'],'manual','published','approved',$1,now(),now()-interval '1 hour')",[user.id]);
  await tx.unsafe("INSERT INTO public.editorial_articles(slug,title,body_markdown,tags,origin,status,review_status) VALUES ('m438-draft','Private analysis','Test content',ARRAY['Match analysis'],'manual','draft','pending')");
  await tx.unsafe('SET LOCAL ROLE factsport_v2_reader');
  const [priv]=await tx.unsafe("SELECT has_table_privilege(current_user,'public.editorial_articles','SELECT') AS private_read,has_table_privilege(current_user,'public.public_editorial_articles','SELECT') AS public_read");
  assert.equal(priv.private_read,false);assert.equal(priv.public_read,true);
  const rows=await tx.unsafe(query,[new Date(now.getTime()-7*86400000).toISOString(),now.toISOString()]);
  assert.deepEqual(rows.map(r=>r.slug),Array.from({length:8},(_,i)=>'m438-analysis-'+(i+1)));
  assert.ok(rows.every(r=>r.tags.includes('Match analysis')&&new Date(r.original_created_at)<new Date(r.published_at)));
  console.log(JSON.stringify({ok:true,exactQuery:true,readerRestricted:true,rows:rows.length,privateExcluded:true,futureExcluded:true,staleExcluded:true,previewExcluded:true,originalDatePreserved:true}));
  throw Error('EXPECTED_ROLLBACK');
 }).catch(e=>{if(e.message!=='EXPECTED_ROLLBACK')throw e;});
}finally{await sql.end();}
