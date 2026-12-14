const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('public editorial, advertising and account copy does not expose deployment instructions',()=>{
 for(const path of ['app/about/page.tsx','app/advertising-policy/page.tsx','app/editorial-standards/page.tsx','app/disclaimer/page.tsx','app/privacy-policy/page.tsx','app/components/Footer.tsx','app/media-login/page.tsx']){
  assert.doesNotMatch(read(path),/public V2 website|V2 implementation|production cutover remains subject|Entra external tenant\/app registration|legacy email allowlist fallback|dedicated editorial database connection/);
 }
 assert.match(read('app/about/page.tsx'),/Football data is also provided by the Football-Data\.org API\./);
});
