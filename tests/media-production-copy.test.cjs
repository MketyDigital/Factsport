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

test('deployment and browser acceptance use the same public wording as the rendered pages',()=>{
 const search=read('app/search/page.tsx');
 const about=read('app/about/page.tsx');
 const login=read('app/media-login/page.tsx');
 const workflow=read('.github/workflows/v2-app-staging.yml');
 const browser=read('scripts/staging-media-visual-audit.cjs');
 assert.match(search,/>Search football news<\/h1>/);
 assert.match(search,/name="q" type="search"/);
 assert.match(workflow,/grep -q 'Search football news'/);
 assert.match(browser,/layout\.heading !== 'Search football news'/);
 assert.match(about,/Football data is also provided by the Football-Data\.org API/);
 assert.match(browser,/requiredAttribution = 'Football data is also provided by the Football-Data\.org API'/);
 assert.match(login,/Sign-in is temporarily unavailable/);
 assert.match(workflow,/grep -q 'Sign-in is temporarily unavailable'/);
 assert.doesNotMatch(workflow,/Search the coverage|Media sign-in is not provisioned yet/);
 assert.doesNotMatch(browser,/Search the coverage|Football data provided by the Football-Data\.org API/);
});
