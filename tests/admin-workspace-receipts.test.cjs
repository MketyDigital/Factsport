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
 assert.match(read('app/components/SiteHeader.tsx'),/pathname.startsWith\('\/admin\/'\)\) return null/);
 assert.match(read('.github/workflows/v2-app-staging.yml'),/node scripts\/verify-staging-admin-workspaces.mjs/);
});
