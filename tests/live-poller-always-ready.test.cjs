const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const {spawnSync}=require('node:child_process');
const root='infra/azure/';
test('warm capacity helper targets existing Flex app, two independent groups and no provisioning or redeployment',()=>{
 const script=fs.readFileSync(root+'functions/live-poller/configure-always-ready-staging.sh','utf8');
 assert.match(script,/APP=factsportv2stg693b87c2/);
 assert.match(script,/FACTSPORT_LIVE_HTTP_ALWAYS_READY:-1/);
 assert.match(script,/FACTSPORT_LIVE_POLL_ALWAYS_READY:-1/);
 assert.match(script,/FACTSPORT_LIVE_INSTANCE_MEMORY_MB:-4096/);
 assert.match(script,/function:pollActiveLiveRoom/);
 assert.match(script,/APPLY-STAGING-WARM-CAPACITY/);
 assert.match(script,/maximumInstanceCount==10/);
 assert.doesNotMatch(script,/az (?:group create|functionapp create|functionapp deployment|functionapp config appsettings set)/);
 for(const path of ['functions/live-poller/configure-always-ready-staging.sh','functions/live-poller/deploy-staging-cloudshell.sh','inspect-logic-standard-staging.sh']){
  const result=spawnSync('bash',['-n',root+path],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
 }
 const inspect=fs.readFileSync(root+'inspect-logic-standard-staging.sh','utf8');
 assert.match(inspect,/ascii_downcase\|gsub\(" ";"\x22\)/);
});
