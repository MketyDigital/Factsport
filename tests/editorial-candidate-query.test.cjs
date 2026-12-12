const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('editorial selection uses explicit parameterized IN lists with fetch_types disabled',()=>{
 const route=fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
 const adapter=fs.readFileSync('lib/adapters/postgres-editorial.ts','utf8');
 assert.equal((route.match(/m\.league IN \$\{sql\(EDITORIAL_COMPETITIONS\)\}/g)||[]).length,4);
 assert.match(adapter,/a\.slug IN \$\{sql\(slugs\)\}/);
 assert.doesNotMatch(route,/ANY\(\$\{EDITORIAL_COMPETITIONS\}/);
 assert.match(route,/sqlState = \/\^\[A-Z0-9\]\{5\}\$\//);
});
test('staging deployment checks editorial candidate modes after deployment authentication, never generating drafts',()=>{
 const wf=fs.readFileSync('.github/workflows/v2-app-staging.yml','utf8');
 const script=fs.readFileSync('scripts/verify-staging-editorial-candidates.mjs','utf8');
 assert.ok(wf.indexOf('Verify dedicated Media automation authentication')<wf.indexOf('Verify deployed editorial candidate selection'));
 assert.match(wf,/node scripts\/verify-staging-editorial-candidates.mjs/);
 assert.match(script,/dryRun:true/);
 assert.doesNotMatch(script,/dryRun:false/);
 assert.match(script,/contextVersion===10/);
});
