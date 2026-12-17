import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('existing approved revision image review checks identity and cannot replace an attachment',()=>{
 const s=read('app/admin/news/media-actions.ts'), ui=read('app/admin/news/NewsroomClient.tsx');
 assert.match(s,/input.confirmRights!==true/);
 assert.match(s,/String\(revisions\[0\].id\)!==input.existingRevisionId/);
 assert.match(s,/String\(attached\[0\].media_id\)!==input.assetId/);
 assert.match(s,/if\(!input.existingRevisionId\) await tx/);
 assert.match(ui,/Publication blocked: an attached image is withdrawn or expired/);
 assert.match(ui,/confirmRights:true/);
});
test('attachment replacement grants are limited to association tables',()=>{
 const s=read('db/migrations/0074_factsport_editorial_attachment_replacement.sql');
 assert.match(s,/GRANT DELETE ON public.editorial_article_media, public.editorial_article_team_media TO factsport_v2_editorial_writer;/);
 assert.equal((s.match(/GRANT DELETE/g)||[]).length,1);
 assert.doesNotMatch(s,/GRANT DELETE ON public.editorial_articles[ ,;]/);
});
