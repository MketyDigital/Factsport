import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('article delivery receipts are fixed read-only aggregates and cannot claim or send',()=>{
 const route=readFileSync('app/api/internal/social/claim/route.ts','utf8');
 const begin=route.indexOf("if(keys?.length===1&&keys[0]==='receiptOnly'");
 const end=route.indexOf('const fixedCanary',begin);
 assert.ok(begin>route.indexOf("if(!executeAuthorized)return reply({error:'Not found'},404);")&&end>begin);
 const receipt=route.slice(begin,end);
 for(const rule of ["SET TRANSACTION READ ONLY","current_user='factsport_v2_social_dispatcher_app'","current_setting('transaction_read_only')='on'","p.distribution_scope='public_media'","c.surface_scope='public_media'","interval '14 days'","provider_started_at","a.error_code","confirmed_provider_receipts","LIMIT 101","rows.slice(0,100)"])assert.ok(receipt.includes(rule),rule);
 assert.doesNotMatch(receipt,/\b(?:INSERT INTO|UPDATE public|DELETE FROM|FOR UPDATE|fetch\(|dispatchSocialProvider|crypto\.randomUUID)/);
 assert.doesNotMatch(receipt,/content_text|link_url|c\.settings|provider_post_url|SELECT p\.id|a\.provider_post_id/);
 assert.match(receipt,/receiptOnly\?:unknown\}\)\.receiptOnly===true/);
});
test('editorial receipt metadata distinguishes a linked draft from released and eligible content',()=>{
 const route=readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
 const start=route.indexOf('if (input.receiptOnly === true)');
 const end=route.indexOf('const autoDaily=',start);
 const receipt=route.slice(start,end);
 for(const rule of ['LEFT JOIN public.editorial_articles','a.status AS article_status','a.automatic_release_at','public.public_automatic_article_social_release','ar.revision_id=g.revision_id','hasArticle:row.has_article === true','socialReleaseEligible:row.social_release_eligible===true','LIMIT 5'])assert.ok(receipt.includes(rule),rule);
 assert.doesNotMatch(receipt,/g\.source_snapshot::text|SELECT g\.subject_key|articleId:|body_markdown|generateDraft\(/);
});
