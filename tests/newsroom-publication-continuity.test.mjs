import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('approval and publication refresh committed state without changing legacy collection',()=>{
 const ui=read('app/admin/news/NewsroomClient.tsx');
 const action=ui.slice(ui.indexOf('  function runAction('),ui.indexOf('\n  return (',ui.indexOf('  function runAction(')));
 assert.match(action,/fetch\('\/api\/admin\/news'/);
 assert.match(action,/setCollection\(refreshed.origin==='imported'\?'legacy':'current'\)/);
 assert.match(action,/setStatusFilter\(next\)/);
 assert.doesNotMatch(action,/window\.location\.reload/);
 assert.match(ui,/Approved · ready to publish/);
 assert.match(ui,/View public post/);
});
test('removal is explicitly confirmed, role-gated and preserves editorial history',()=>{
 const ui=read('app/admin/news/NewsroomClient.tsx'), adapter=read('lib/adapters/postgres-admin-workspace.ts'), actions=read('app/admin/news/actions.ts');
 assert.match(ui,/canArchive && article.status !== 'archived'/);
 assert.match(ui,/Confirm removal/);
 assert.match(adapter,/canArchive:roles.some\(role=>\['publisher','media_admin'\]/);
 const archive=actions.slice(actions.indexOf('export async function archiveEditorialArticle'),actions.indexOf('export async function addEditorialSource'));
 assert.match(archive,/authorizeMediaEditorialAction\('archive'\)/);
 assert.match(archive,/status='archived'/);
 assert.doesNotMatch(archive,/DELETE FROM/);
 assert.match(archive,/revalidateEditorial\(\[slug\]\)/);
});
test('news list and article routes avoid stale publication and removal caches',()=>{
 for(const p of ['app/news/page.tsx','app/news/[slug]/page.tsx'])assert.match(read(p),/export const dynamic = 'force-dynamic'/);
 const actions=read('app/admin/news/actions.ts');
 assert.match(actions,/revalidateEditorial\(slugs\)/);
 assert.match(actions,/published_at=CASE WHEN origin='imported' THEN original_created_at/);
 assert.match(actions,/queuePublishedArticleShares/);
 assert.match(actions,/origin='automated' THEN COALESCE\(original_created_at, created_at\)/);
});
