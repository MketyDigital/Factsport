const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('article shares are revision-bound and checked both at claim and handoff',()=>{
 const schedule=read('app/admin/social/actions.ts');
 const claim=read('app/api/internal/social/claim/route.ts');
 const deliver=read('app/api/internal/social/deliver/route.ts');
 assert.match(schedule,/SELECT revision_id::text FROM public\.public_social_article_release/);
 assert.match(schedule,/article_id, article_revision_id, channel_id/);
 assert.match(schedule,/\$\{articleRevisionId\}::uuid/);
 assert.match(schedule,/\(row\.article_revision_id \|\| null\) === articleRevisionId/);
 assert.match(claim,/article_release_no_longer_eligible/);
 for(const source of [claim,deliver]){
  assert.match(source,/release\.article_id=p\.article_id/);
  assert.match(source,/p\.article_revision_id IS NULL OR release\.revision_id=p\.article_revision_id/);
  assert.match(source,/public\.public_automatic_article_social_release ar WHERE ar\.article_id=p\.article_id AND ar\.revision_id=p\.article_revision_id AND ar\.kind=p\.auto_article_kind AND ar\.policy=p\.automatic_content_policy/);
  assert.match(source,/public\.public_social_article_route_enabled route WHERE route\.kind=p\.auto_article_kind AND route\.channel_id=p\.channel_id/);
 }
 assert.match(deliver,/row\.article_release_eligible!==true/);
 assert.ok(deliver.indexOf('if (job.channelInvalid)')<deliver.indexOf('await dispatchSocialProvider(job)'));
});
test('eligibility is a narrow view of the latest published revision, not editorial content access',()=>{
 const s=read('db/migrations/0069_factsport_social_article_release_boundary.sql');
 assert.match(s,/SELECT a\.id AS article_id,r\.id AS revision_id/);
 assert.match(s,/workflow_status='published'/);
 assert.match(s,/ORDER BY revision_number DESC LIMIT 1/);
 assert.match(s,/a\.status='published' AND a\.review_status='approved'/);
 assert.match(s,/r\.public_media_policy_confirmed_at IS NOT NULL/);
 assert.match(s,/GRANT SELECT ON public\.public_social_article_release TO factsport_v2_editorial_writer,factsport_v2_social_dispatcher/);
 assert.doesNotMatch(s,/GRANT SELECT ON public\.editorial_articles|GRANT SELECT ON public\.editorial_article_revisions/);
});
