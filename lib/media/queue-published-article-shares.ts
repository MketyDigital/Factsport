import 'server-only';
import {env} from 'cloudflare:workers';
import {isFactsportSocialDispatchReady,isFactsportSocialMediaProviderReady,type FactsportSocialProvider} from '@/lib/adapters/postgres-client';
import {inspectPublicMediaArticle} from '@/lib/public-media-content-policy';
import {planPublishedArticleShares} from './daily-article-social.mjs';
export const DAILY_SOCIAL_POLICY='factsport-daily-social-v1';
const MATCH_SOCIAL_POLICY='factsport-match-social-v1';
/** Queue only within a first-publication transaction; no provider call here. */
export async function queuePublishedArticleShares(tx:any,input:{articleId:string;revisionId:string;origin:string;snapshot:any;actorId:string|null}){
 const {articleId,revisionId,origin,snapshot,actorId}=input;
 if(origin==='imported'||!isFactsportSocialDispatchReady()||(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY==='true'||!inspectPublicMediaArticle(snapshot).eligible)return 0;
 const [release]=await tx`SELECT revision_id::text FROM public.public_social_article_release WHERE article_id=${articleId}::uuid AND revision_id=${revisionId}::uuid`;
 if(!release)return 0;
 const runs=await tx`SELECT task,subject_key,status FROM public.media_ai_generation_runs WHERE article_id=${articleId}::uuid LIMIT 2`;
 const routes=await tx`SELECT kind,channel_id::text,is_enabled,include_cover FROM public.media_social_article_routes WHERE is_enabled=true`;
 if(!routes.length)return 0;
 const channels=await tx`SELECT id::text,provider,channel_key,settings,is_enabled,supports_media,surface_scope FROM public.media_social_channels`;
 // For optional social covers, retain the previous stricter public-use projection.
 const [cover]=await tx`SELECT m.id::text,m.content_type,m.byte_size FROM public.editorial_article_media am JOIN public.media_assets m ON m.id=am.media_id
 WHERE am.article_id=${articleId}::uuid AND am.placement='hero' AND am.position=0
 AND m.media_kind='image' AND m.is_public=true AND m.rights_status IN ('owned','licensed','editorial_exception')
 AND m.rights_reviewed_by IS NOT NULL AND m.rights_reviewed_at IS NOT NULL AND (m.usage_expires_at IS NULL OR m.usage_expires_at>now())
 AND NOT EXISTS(SELECT 1 FROM public.media_asset_derivatives d JOIN public.media_assets source ON source.id=d.source_asset_id WHERE d.derivative_asset_id=m.id AND (source.rights_status NOT IN ('owned','licensed','editorial_exception') OR source.rights_reviewed_by IS NULL OR source.rights_reviewed_at IS NULL OR (source.usage_expires_at IS NOT NULL AND source.usage_expires_at<=now()))) LIMIT 1 FOR SHARE OF m`;
 const plan=planPublishedArticleShares({origin,runs,release:{eligible:true,articleId,revisionId,title:snapshot.title,slug:snapshot.slug,excerpt:snapshot.excerpt,bodyMarkdown:snapshot.body_markdown},
 channels:channels.map((c:any)=>({...c,mediaReady:isFactsportSocialMediaProviderReady(c.provider as FactsportSocialProvider)})),routes,cover:cover?{id:String(cover.id),contentType:String(cover.content_type),byteSize:Number(cover.byte_size),eligible:true}:null,nowMs:Date.now()});
 let count=0;
 for(const job of plan){
  const policy=actorId?null:job.kind==='news_article'?MATCH_SOCIAL_POLICY:DAILY_SOCIAL_POLICY;
  if(policy){
   const [system]=await tx`SELECT revision_id::text FROM public.public_automatic_article_social_release WHERE article_id=${articleId}::uuid AND revision_id=${revisionId}::uuid AND kind=${job.kind} AND policy=${policy}`;
   if(!system)continue;
  }
  if(!inspectPublicMediaArticle({title:job.contentText,canonical_url:job.linkUrl}).eligible)continue;
  const existing=await tx`SELECT id FROM public.media_social_publications WHERE article_id=${articleId}::uuid AND channel_id=${job.channelId}::uuid AND status IN ('scheduled','queued','publishing','published','failed') LIMIT 1`;
  if(existing.length)continue;
  const [publication]=await tx`INSERT INTO public.media_social_publications(article_id,article_revision_id,auto_article_kind,channel_id,content_text,media_asset_ids,link_url,status,scheduled_at,idempotency_key,created_by,updated_by,distribution_scope,public_content_confirmed_by,public_content_confirmed_at,automatic_content_policy)
  VALUES(${articleId}::uuid,${revisionId}::uuid,${job.kind},${job.channelId}::uuid,${job.contentText},ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(job.mediaAssetIds)}::text::jsonb) AS entries(value)),${job.linkUrl},'scheduled',now(),${job.idempotencyKey},${actorId}::uuid,${actorId}::uuid,'public_media',${actorId}::uuid,CASE WHEN ${actorId}::uuid IS NULL THEN NULL ELSE now() END,${policy})
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`;
  if(!publication)continue;
  await tx`INSERT INTO public.media_social_outbox(publication_id,status,available_at) VALUES (${publication.id}::uuid,'pending',now())`;
  await tx`INSERT INTO public.media_editorial_audit_events(actor_user_id,action,article_id,revision_id,details) VALUES(${actorId}::uuid,'social_scheduled',${articleId}::uuid,${revisionId}::uuid,${JSON.stringify({publicationId:publication.id,channelId:job.channelId,automatic:true,kind:job.kind,matchday:job.day,policy:policy??'human_publication'})}::text::jsonb)`;
  count++;
 }
 return count;
}
