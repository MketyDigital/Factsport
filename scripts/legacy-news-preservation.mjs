// Owner-only local migration. No raw news, credentials or approved IDs in Git/CI logs.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const columns='id,slug,title,body,content,image_url,team_1_logo,team_2_logo,author,category,created_at,original_source_id,is_headline,is_breaking';
export function classifyLegacyNews(row){
 const slug=String(row.slug||'').toLowerCase();
 if(/^daily-briefing-\d{4}-\d{2}-\d{2}$|^matchday-roundup-\d{4}-\d{2}-\d{2}$/.test(slug))return 'known_automated';
 if(/(?:^|-)(?:round-?up|daily-briefing|daily-preview|daily-summary|morning-preview|evening-summary)(?:-|$)/.test(slug))return 'automation_review_excluded';
 return 'editorial_review';
}
const digest=row=>createHash('sha256').update(JSON.stringify(Object.fromEntries(columns.split(',').map(k=>[k,row[k]??null])))).digest('hex');
const body=row=>typeof row.body==='string'&&row.body.trim()?row.body:typeof row.content==='string'?row.content:'';
async function readLegacy(env){
 const u=new URL(env.NEXT_PUBLIC_SUPABASE_URL||'');
 if(u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw Error('Unexpected legacy origin');
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key||/[\r\n]/.test(key))throw Error('Legacy credential missing');
 const rows=[];
 for(let offset=0;offset<20000;offset+=100){
  const url=new URL('/rest/v1/news',u);
  url.searchParams.set('select',columns);url.searchParams.set('order','id.asc');
  url.searchParams.set('limit','100');url.searchParams.set('offset',String(offset));
  const res=await fetch(url,{headers:{apikey:key,Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('Legacy read refused');
  const batch=await res.json();if(!Array.isArray(batch)||batch.length>100)throw Error('Unexpected legacy page');
  rows.push(...batch);
  if(batch.length<100){if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>!uuid.test(r.id)))throw Error('Unexpected source identity');return rows;}
 }
 throw Error('Inventory limit exceeded');
}
async function privateWrite(path,value){await fs.writeFile(path,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});}
async function privateRead(path){const stat=await fs.stat(path);if((stat.mode&0o077)!==0||!stat.isFile())throw Error('Private file permissions required');return JSON.parse(await fs.readFile(path,'utf8'));}
export function buildReview(rows){
 return rows.filter(r=>classifyLegacyNews(r)==='editorial_review').map(r=>({id:r.id,slug:r.slug,title:r.title,author:r.author,category:r.category,created_at:r.created_at,hasImage:!!r.image_url,original_source_id:r.original_source_id,sourceHash:digest(r),decision:'pending',evidence:''}));
}
export function approvedRows(rows,manifest){
 if(!Array.isArray(manifest)||new Set(manifest.map(r=>r.id)).size!==manifest.length)throw Error('Invalid review manifest');
 const indexed=new Map(rows.map(r=>[r.id,r]));
 return manifest.filter(r=>r.decision==='approved_human').map(entry=>{
  const r=indexed.get(entry.id);
  if(!r||classifyLegacyNews(r)!=='editorial_review'||entry.sourceHash!==digest(r)||typeof entry.evidence!=='string'||!entry.evidence.trim()||entry.evidence.length>1000)throw Error('Unapproved, altered or excluded article');
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug)||r.slug.length>180||typeof r.title!=='string'||r.title.length<5||r.title.length>240||!body(r).trim()||body(r).length>100000||!Number.isFinite(Date.parse(r.created_at)))throw Error('Article requires manual cleanup before import');
  return {row:r,evidence:entry.evidence};
 });
}
async function main(){
 const [mode,dir]=process.argv.slice(2);
 if(!dir||!['inventory','dry-run','apply'].includes(mode))throw Error('Usage: node scripts/legacy-news-preservation.mjs inventory|dry-run|apply PRIVATE_DIRECTORY');
 if(mode==='inventory'){
  await fs.mkdir(dir,{mode:0o700});
  const rows=await readLegacy(process.env);
  await privateWrite(dir+'/legacy-news-backup.json',rows);
  await privateWrite(dir+'/editorial-review.json',buildReview(rows));
  const counts={total:rows.length,known_automated:0,automation_review_excluded:0,editorial_review:0};
  for(const r of rows)counts[classifyLegacyNews(r)]++;
  console.log(JSON.stringify(counts));return;
 }
 const rows=await privateRead(dir+'/legacy-news-backup.json'),manifest=await privateRead(dir+'/editorial-review.json');
 const approved=approvedRows(rows,manifest);
 if(!approved.length)throw Error('No explicitly approved human articles');
 if(mode==='dry-run'){console.log(JSON.stringify({approved:approved.length,excluded:rows.length-approved.length,writes:0}));return;}
 if(process.env.FACTSPORT_LEGACY_NEWS_CONFIRM!=='IMPORT-APPROVED-HUMAN-DRAFTS'||!uuid.test(process.env.FACTSPORT_MEDIA_ADMIN_ID||''))throw Error('Explicit import confirmation and real Media admin required');
 // Re-read the source to prevent importing a changed article against stale review.
 const fresh=await readLegacy(process.env);const verified=approvedRows(fresh,manifest);
 if(verified.length!==approved.length)throw Error('Source changed');
 const postgres=(await import('postgres')).default;
 const url=process.env.FACTSPORT_EDITORIAL_DATABASE_URL||'';
 if(!url)throw Error('Dedicated V2 editorial database connection required');
 const parsed=new URL(url);
 if(parsed.hostname!=='mketypostgres.postgres.database.azure.com'||parsed.pathname!=='/factsport_v2')throw Error('Unexpected destination');
 const sql=postgres(url,{ssl:'require',max:1,prepare:false,connect_timeout:10,idle_timeout:5,fetch_types:false});
 try{
  const actor=process.env.FACTSPORT_MEDIA_ADMIN_ID;
  const report=await sql.begin(async tx=>{
   const [identity]=await tx`SELECT current_database()='factsport_v2' AND current_user='factsport_v2_editorial_writer' AS ok`;
   if(!identity?.ok)throw Error('Destination identity refused');
   const [admin]=await tx`SELECT EXISTS(SELECT 1 FROM public.media_editorial_memberships WHERE user_id=${actor}::uuid AND role_key='media_admin' AND revoked_at IS NULL) AS ok`;
   if(!admin?.ok)throw Error('Media administrator not authorized');
   let inserted=0,existing=0;
   for(const {row:r,evidence} of verified){
    const snapshot={title:r.title,slug:r.slug,excerpt:null,body_markdown:body(r),category:String(r.category||'Football').slice(0,80),team_1_name:null,team_2_name:null,tags:[],seo_title:null,seo_description:null,canonical_url:null,author_display_name:String(r.author||'FactSport Desk').slice(0,120),is_headline:!!r.is_headline,is_breaking:!!r.is_breaking};
    const prior=await tx`SELECT id,origin,legacy_media_references FROM public.editorial_articles WHERE id=${r.id}::uuid OR slug=${r.slug} FOR UPDATE`;
    if(prior.length){
     if(prior.length===1&&prior[0].id===r.id&&prior[0].origin==='imported'&&prior[0].legacy_media_references?.sourceHash===digest(r)){existing++;continue;}
     throw Error('Conflicting existing article; no overwrite allowed');
    }
    const provenance={legacyNewsId:r.id,sourceHash:digest(r),image_url:r.image_url??null,team_1_logo:r.team_1_logo??null,team_2_logo:r.team_2_logo??null,original_source_id:r.original_source_id??null,reviewEvidence:evidence};
    const created=await tx`
     INSERT INTO public.editorial_articles(id,slug,title,body_markdown,category,author_display_name,is_headline,is_breaking,status,review_status,origin,created_by,updated_by,original_created_at,legacy_body,legacy_content,legacy_media_references)
     VALUES(${r.id}::uuid,${r.slug},${r.title},${snapshot.body_markdown},${snapshot.category},${snapshot.author_display_name},${snapshot.is_headline},${snapshot.is_breaking},'draft','pending','imported',${actor}::uuid,${actor}::uuid,${r.created_at}::timestamptz,${r.body??null},${r.content??null},${JSON.stringify(provenance)}::jsonb) RETURNING id`;
    const revision=await tx`INSERT INTO public.editorial_article_revisions(article_id,revision_number,snapshot,changed_by,change_note,workflow_status)
      VALUES(${created[0].id}::uuid,1,${JSON.stringify(snapshot)}::jsonb,${actor}::uuid,'Approved human legacy article imported privately','draft') RETURNING id`;
    await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details)
      VALUES(${actor}::uuid,'draft_saved',${created[0].id}::uuid,${revision[0].id}::uuid,${JSON.stringify({origin:'imported',legacyNewsId:r.id})}::jsonb)`;
    inserted++;
   }
   return {inserted,existing,published:0,socialMessages:0};
  });
  console.log(JSON.stringify(report));
 }finally{await sql.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('STOP: legacy news operation refused or failed; no sensitive details logged.');process.exitCode=1;});
