import 'server-only';
import { revalidatePath } from 'next/cache';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';
import {queuePublishedArticleShares} from './queue-published-article-shares';
import { inspectPublicMediaArticle } from '@/lib/public-media-content-policy';
import { fingerprintAiFacts } from '@/lib/media/ai-editorial-jobs.mjs';
import { factsportMediaBucket } from '@/lib/adapters/factsport-cloudflare-bindings';
export const DAILY_AUTO_POLICY='factsport-daily-auto-release-v1';
export const MATCH_AUTO_POLICY='factsport-match-auto-release-v1';
export const MATCH_SUBJECT=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type DailyTask='editorial-preview'|'results-roundup';
type MatchTask='editorial-preview'|'match-analysis';
type ReleaseTarget={task:DailyTask;day:string}|{task:MatchTask;matchId:string};
/** Only untouched first revisions from explicitly marked scheduled runs. */
export async function publishScheduledEditorial(input:{articleId:string;revisionId:string}&ReleaseTarget){
 const matchId='matchId' in input?input.matchId:null;
 const day='day' in input?input.day:null;
 if(matchId!==null ? !MATCH_SUBJECT.test(matchId) : !day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const expectedSlug=matchId!==null
  ? `ai-match-${input.task==='editorial-preview'?'preview':'analysis'}-${matchId.replaceAll('-','')}`
  : `${input.task==='editorial-preview'?'morning-football-preview':'evening-football-roundup'}-${day}`;
 const policy=matchId!==null?MATCH_AUTO_POLICY:DAILY_AUTO_POLICY;
 const subject=matchId??'daily-'+day;
 const published=await withFactsportEditorialPostgres(sql=>sql.begin(async tx=>{
  const [a]=await tx`SELECT id,slug,title,excerpt,canonical_url,origin,status,review_status,created_at,body_markdown FROM public.editorial_articles WHERE id=${input.articleId}::uuid FOR UPDATE`;
  if(!a||a.origin!=='automated'||a.status!=='draft'||a.review_status!=='pending'||a.slug!==expectedSlug)return false;
  const [r]=await tx`SELECT id,revision_number,workflow_status,changed_by,snapshot::text AS snapshot_text FROM public.editorial_article_revisions WHERE article_id=${input.articleId}::uuid ORDER BY revision_number DESC LIMIT 1 FOR UPDATE`;
  if(!r||String(r.id)!==input.revisionId||r.revision_number!==1||r.changed_by!==null||r.workflow_status!=='draft')return false;
  const [run]=await tx`SELECT content_sha256,claim_source_refs::text AS claims,source_snapshot::text AS source FROM public.media_ai_generation_runs WHERE article_id=${input.articleId}::uuid AND revision_id=${input.revisionId}::uuid AND task=${input.task} AND subject_key=${subject} AND status='draft_created' AND (${matchId}::uuid IS NULL OR created_at>=now()-interval '2 hours') FOR SHARE`;
  if(!run)return false;
  const source=JSON.parse(run.source),snapshot=JSON.parse(r.snapshot_text),claims=JSON.parse(run.claims);
  const subjectVerified=matchId!==null
   ? Array.isArray(source.sourceIds)&&source.sourceIds.length===1&&source.sourceIds[0]===matchId&&Array.isArray(source.facts)&&source.facts.length===1&&source.facts[0]?.id===matchId
   : source.day===day;
  if(source.automaticReleasePolicy!==policy||!subjectVerified||snapshot.automatic_release_policy!==policy||snapshot.slug!==expectedSlug||snapshot.body_markdown!==a.body_markdown||!Array.isArray(claims)||!claims.length||String(run.content_sha256).trim()!==await fingerprintAiFacts({bodyMarkdown:snapshot.body_markdown})||!inspectPublicMediaArticle(snapshot).eligible)return false;
  if(matchId!==null&&(snapshot.title!==a.title||snapshot.excerpt!==a.excerpt||snapshot.canonical_url!==a.canonical_url))return false;
  const attachments=await tx`SELECT rm.placement,rm.position,rm.remove_media,m.id::text AS id,m.object_key,m.sha256,m.byte_size,m.content_type,m.rights_status,m.usage_expires_at FROM public.editorial_article_revision_media rm JOIN public.media_assets m ON m.id=rm.media_id WHERE rm.revision_id=${input.revisionId}::uuid FOR UPDATE OF rm,m`;
  if(attachments.length!==1||attachments[0].placement!=='hero'||attachments[0].position!==0||attachments[0].remove_media)return false;
  const cover=attachments[0];
  if(!/^editorial\/generated\/[a-f0-9]{32}$/.test(cover.object_key)||cover.content_type!=='image/png'||['rejected','expired'].includes(cover.rights_status)||cover.usage_expires_at&&new Date(cover.usage_expires_at).valueOf()<=Date.now())return false;
  const [audit]=await tx`SELECT id FROM public.media_editorial_audit_events WHERE article_id=${input.articleId}::uuid AND revision_id=${input.revisionId}::uuid AND action='media_uploaded' AND details->>'generated'='true' AND details->>'assetId'=${cover.id} AND actor_user_id IS NULL LIMIT 1`;
  if(!audit)return false;
  const object=await factsportMediaBucket().head(cover.object_key) as {size?:number;customMetadata?:Record<string,string>}|null;
  if(!object||object.size!==Number(cover.byte_size)||object.customMetadata?.sha256!==String(cover.sha256).trim())return false;
  const other=await tx`SELECT 1 FROM public.editorial_article_revision_videos WHERE revision_id=${input.revisionId}::uuid LIMIT 1`;
  if(other.length)return false;
  await tx`INSERT INTO public.editorial_article_media(article_id,media_id,placement,position) VALUES(${input.articleId}::uuid,${cover.id}::uuid,'hero',0)`;
  await tx`UPDATE public.media_assets SET is_public=true,updated_at=now() WHERE id=${cover.id}::uuid`;
  await tx`UPDATE public.editorial_article_revisions SET workflow_status='published',published_at=now(),automatic_release_at=now(),automatic_release_policy=${policy} WHERE id=${input.revisionId}::uuid`;
  await tx`UPDATE public.editorial_articles SET status='published',published_at=COALESCE(original_created_at,created_at),automatic_release_at=now(),automatic_review_pending=true,updated_at=now() WHERE id=${input.articleId}::uuid`;
  await tx`INSERT INTO public.media_editorial_audit_events(action,article_id,revision_id,details) VALUES('published',${input.articleId}::uuid,${input.revisionId}::uuid,${JSON.stringify({automatic:true,policy,task:input.task,...(matchId!==null?{matchId}:{day}),adminReviewPending:true})}::text::jsonb)`;
  await queuePublishedArticleShares(tx,{...input,origin:'automated',snapshot,actorId:null});
  return true;
 }));
 if(published)for(const path of ['/admin/news','/news','/news/'+expectedSlug,'/','/sitemap.xml'])try{revalidatePath(path)}catch{}
 return published;
}
