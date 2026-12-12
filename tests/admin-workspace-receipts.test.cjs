const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('admin workspace diagnostic uses the same loaders but never discloses private rows',()=>{
 const route=read('app/api/internal/editorial-ai/workspace/route.ts');
 assert.match(route,/FACTSPORT_ENVIRONMENT!=='staging'/);
 assert.match(route,/isEditorialAiAutomationAuthorized\(request\)/);
 assert.match(route,/private, no-store/);
 assert.match(route,/await load\(\);receipts.push/);
 assert.match(route,/NextResponse.json\(\{ok,receipts\}/);
 for(const [path,loader] of [['news','loadAdminNewsroom'],['social','loadAdminSocial'],['settings','loadAdminSettings'],['settings/ai','loadAdminAiSettings']]){
  const page=read('app/admin/'+path+'/page.tsx');
  assert.match(page,/authorizeMediaEditorialAction\(/);
  const actual=path==='news'?read('app/api/admin/news/route.ts'):page;
  assert.ok(actual.includes('await '+loader+'()'));
  assert.match(actual,/authorizeMediaEditorialAction\(/);
  assert.ok(route.includes(path==='news'?'verifyAdminNewsroomPayload':loader));
 }
 assert.match(read('.github/workflows/v2-app-staging.yml'),/node scripts\/verify-staging-admin-workspaces.mjs/);
});

test('workspace diagnostic retains both existing security gates',()=>{
 const script=read('scripts/verify-staging-admin-workspaces.mjs');
 assert.match(script,/process.env.FACTSPORT_STAGING_TOKEN/);
 assert.match(script,/x-factsport-staging-token/);
 assert.match(script,/stagingOnly.status!==404/);
 assert.match(script,/bearerOnly.status!==404/);
 assert.match(script,/\.\.\.stagingHeaders,Authorization/);
 assert.match(script,/Workspace receipt HTTP/);
});

test('Newsroom page uses private session-authorized list request rather than render-time database read',()=>{
 const page=read('app/admin/news/page.tsx');
 const route=read('app/api/admin/news/route.ts');
 const loader=read('app/admin/news/NewsroomLoader.tsx');
 assert.match(page,/<NewsroomLoader \/>/);
 assert.doesNotMatch(page,/await loadAdminNewsroom/);
 assert.match(route,/authorizeMediaEditorialAction\('read'\)/);
 assert.match(route,/private, no-store/);
 assert.match(route,/if \(!access.ok\) return/);
 assert.match(route,/await loadAdminNewsroom\(\)/);
 assert.match(loader,/fetch\('\/api\/admin\/news'/);
 assert.match(loader,/credentials:'same-origin',cache:'no-store'/);
 assert.match(loader,/<NewsroomClient \{\.\.\.state.data\}/);
 assert.doesNotMatch(loader,/sessionStorage|localStorage/);
});
