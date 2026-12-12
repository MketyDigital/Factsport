const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const {spawnSync}=require('node:child_process');
test('Standard history receipt helper is read-only and does not expose secure action bodies',()=>{
 const path='infra/azure/inspect-standard-sports-history.sh';
 const text=fs.readFileSync(path,'utf8');
 const parsed=spawnSync('bash',['-n',path],{encoding:'utf8'});
 assert.equal(parsed.status,0,parsed.stderr);
 assert.match(text,/--method get/);
 assert.doesNotMatch(text,/--method (post|put|patch|delete)|az webapp config appsettings set|az logicapp deployment/);
 assert.match(text,/Refresh_competition_snapshots/);
 assert.match(text,/Import_ESPN_only_cup_fixtures/);
 assert.match(text,/Parent loop success is not proof/);
 assert.match(text,/pages>=20/);
});
