const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root='infra/azure/';
const read=path=>JSON.parse(fs.readFileSync(root+path,'utf8'));
test('Standard stateful package preserves both Consumption definitions except parameter location',()=>{
  const manifest=read('logic-standard-staging-manifest.json');
  const parameters=read('logic-standard-staging/parameters.json');
  assert.equal(manifest.sku,'WS1');
  assert.equal(manifest.workflows.length,2);
  assert.deepEqual(manifest.workflows.map(w=>w.source),['la-factsport-v2-staging','la-factsport-media-sports-sync-staging']);
  assert.equal(manifest.storage,'fsplogicstd693b87c2');
  assert.equal(manifest.frontDoor.profile,'afd-mkety-shared');
  assert.equal(manifest.frontDoor.endpoint,'factsport-media-edge-693b87c2');
  const allNames=new Set();
  for(const entry of manifest.workflows){
    const original=read(entry.template).resources[0].properties.definition;
    const actual=read('logic-standard-staging/'+entry.name+'/workflow.json');
    assert.equal(actual.kind,'Stateful');
    for(const [key,value] of Object.entries(original.parameters)){
      assert.ok(!allNames.has(key),'shared parameter name collision');
      allNames.add(key);
      assert.equal(entry.bindings[key].secret,value.type.toLowerCase()==='securestring');
      assert.deepEqual(parameters[key],{type:'String',value:"@appsetting('"+entry.bindings[key].setting+"')"});
    }
    delete original.parameters;
    assert.deepEqual(actual.definition,original);
    function check(actions){for(const action of Object.values(actions||{})){
      if(action.type==='Http'){
        assert.deepEqual(action.runtimeConfiguration.secureData.properties,['inputs','outputs']);
        assert.match(action.inputs.headers.Authorization,/parameters\('/);
      }
      check(action.actions);check(action.else?.actions);
    }}
    check(actual.definition.actions);
  }
  assert.deepEqual(Object.keys(parameters).sort(),[...allNames].sort());
});

 test('Standard inventory accepts Azure array and paginated shapes and rejects unknown responses',()=>{
  const {spawnSync}=require('node:child_process');
  const parse=value=>spawnSync('jq',['-e','-f',root+'standard-workflow-inventory.jq'],{input:JSON.stringify(value),encoding:'utf8'});
  for(const input of [[],{value:[]}]){const r=parse(input);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),{workflows:[],hasNextPage:false});}
  const item={name:'sports-sync',properties:{kind:'Stateful',state:'Disabled'}};
  for(const input of [[item],{value:[item],nextLink:'next'}]){const r=parse(input);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout).workflows,[{name:'sports-sync',kind:'Stateful',state:'Disabled'}]);assert.equal(JSON.parse(r.stdout).hasNextPage,!Array.isArray(input));}
  for(const input of [{error:{code:'Unauthorized'}},{},null,[null]])assert.notEqual(parse(input).status,0);
  const script=fs.readFileSync(root+'inspect-logic-standard-staging.sh','utf8');assert.match(script,/hasNextPage==false and \(\.workflows\|length\)==0/);
 });

 test('Azure evaluated recurrence metadata is ignored only when identical to the declared recurrence',()=>{
  const {spawnSync}=require('node:child_process');const rec={frequency:'Minute',interval:1,timeZone:'UTC'};
  const run=value=>spawnSync('jq',['-e','-f',root+'normalize-standard-source-definition.jq'],{input:JSON.stringify(value),encoding:'utf8'});
  const original={triggers:{EveryMinute:{type:'Recurrence',recurrence:rec}},actions:{}};
  const evaluated=structuredClone(original);evaluated.triggers.EveryMinute.evaluatedRecurrence=rec;
  const good=run(evaluated);assert.equal(good.status,0,good.stderr);assert.deepEqual(JSON.parse(good.stdout),original);
  evaluated.triggers.EveryMinute.evaluatedRecurrence={...rec,interval:2};assert.notEqual(run(evaluated).status,0);
 });

 test('disabled Standard deployment is fail-closed and does not provision or switch resources',()=>{
  const script=fs.readFileSync(root+'deploy-logic-standard-staging-disabled.sh','utf8');
  const result=require('node:child_process').spawnSync('bash',['-n',root+'deploy-logic-standard-staging-disabled.sh'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.match(script,/DEPLOY-BOTH-DISABLED/);
  assert.match(script,/inspect-logic-standard-staging.sh/);
  assert.match(script,/hasNextPage==false and \(\.workflows\|length\)==0/);
  assert.match(script,/out\[name\]="Disabled"/);
  assert.match(script,/getpass\.getpass/);
  assert.match(script,/az logicapp deployment source config-zip/);
  assert.doesNotMatch(script,/az (?:group create|storage account create|logic workflow (?:create|update|delete)|afd (?:profile|endpoint|route) (?:create|update|delete))/);
 });

 test('coordinated recovery exports credentials only after source is restored and stages disabled',()=>{
  const wrapper=fs.readFileSync(root+'recover-and-stage-logic-standard.sh','utf8');
  const recovery=fs.readFileSync(root+'recover-media-sports-staging-cloudshell.sh','utf8');
  const deploy=fs.readFileSync(root+'deploy-logic-standard-staging-disabled.sh','utf8');
  for(const file of ['recover-and-stage-logic-standard.sh','recover-media-sports-staging-cloudshell.sh','deploy-logic-standard-staging-disabled.sh'])assert.equal(require('node:child_process').spawnSync('bash',['-n',root+file]).status,0);
  assert.ok(wrapper.indexOf('inspect-logic-standard-staging.sh')<wrapper.indexOf('recover-media-sports-staging-cloudshell.sh'));
  assert.ok(wrapper.indexOf('recover-media-sports-staging-cloudshell.sh')<wrapper.indexOf('deploy-logic-standard-staging-disabled.sh'));
  assert.match(wrapper,/RECOVER-AND-STAGE-DISABLED/);
  assert.match(recovery,/PHASE=complete[\s\S]*cat "\$TMP\/handoff.json" > "\$HANDOFF"/);
  assert.match(deploy,/if handoff:/);
  assert.match(deploy,/stat.S_IMODE\(mode.st_mode\) != 0o600/);
 });

 test('documented ARM workflow envelope exposes flowState and rejects null state',()=>{
 const run=value=>require('node:child_process').spawnSync('jq',['-e','-f',root+'standard-workflow-inventory.jq'],{input:JSON.stringify(value),encoding:'utf8'});
 const item={name:'la-factsport-standard-staging/sports-sync',kind:'Stateful',properties:{flowState:'Disabled',health:{state:'Healthy'}}};
 const r=run({value:[item],nextLink:null});assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).workflows[0].state,'Disabled');
 assert.notEqual(run([{name:'sports-sync',kind:'Stateful',properties:{}}]).status,0);
 const script=fs.readFileSync(root+'verify-logic-standard-staging-deployed.sh','utf8');assert.equal(require('node:child_process').spawnSync('bash',['-n',root+'verify-logic-standard-staging-deployed.sh']).status,0);
 assert.match(script,/\/workflows\?api-version=2025-03-01/);assert.match(script,/health.state=="Healthy"/);assert.doesNotMatch(script,/az (?:webapp config appsettings set|deployment|logicapp deployment|rest --method post)/);
 });

 test('Standard scheduler handoff disables and drains the old scheduler before enabling the new one, and rollback reverses ordering',()=>{
 const s=fs.readFileSync(root+'switch-logic-standard-sports-staging.sh','utf8');
 assert.equal(require('node:child_process').spawnSync('bash',['-n',root+'switch-logic-standard-sports-staging.sh']).status,0);
 assert.ok(s.indexOf('PHASE=disable-consumption')<s.indexOf('PHASE=drain-consumption'));
 assert.ok(s.indexOf('PHASE=drain-consumption')<s.indexOf('PHASE=enable-standard'));
 assert.ok(s.indexOf('PHASE=rollback-disable-standard')<s.indexOf('PHASE=rollback-drain-standard'));
 assert.ok(s.indexOf('PHASE=rollback-drain-standard')<s.indexOf('PHASE=rollback-enable-consumption'));
 assert.match(s,/Verify_Football_data_final_results/);assert.match(s,/CUTOVER-STAGING-SPORTS/);assert.match(s,/RESTORE-CONSUMPTION/);
 assert.doesNotMatch(s,/az (?:deployment group create|group create|logicapp deployment|storage account create)/);
 });
