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
  assert.ok(page.includes('await '+loader+'()'));
  assert.ok(route.includes(loader));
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
