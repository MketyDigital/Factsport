import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('legacy first publication preserves source date and cannot promote it as new',()=>{
 const actions=fs.readFileSync('app/admin/news/actions.ts','utf8');
 assert.match(actions,/published_at=CASE WHEN origin='imported' THEN original_created_at WHEN origin='automated' THEN COALESCE\(original_created_at, created_at\) ELSE COALESCE\(published_at, now\(\)\) END/);
 assert.match(actions,/is_headline=CASE WHEN origin='imported' THEN false/);
 assert.match(actions,/is_breaking=CASE WHEN origin='imported' THEN false/);
 assert.match(actions,/Legacy article needs a valid original date/);
 const ui=fs.readFileSync('app/admin/news/NewsroomClient.tsx','utf8');
 assert.match(ui,/Legacy archive/);
 assert.match(ui,/collection==='legacy'\?article.origin==='imported':article.origin!=='imported'/);
 assert.match(ui,/Publish to archive/);
});
